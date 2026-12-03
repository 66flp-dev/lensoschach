// LensoSchach – Engine-Anbindung (F310, Abschnitt 3)
// Reihenfolge: Stockfish 19 lite (WebAssembly) -> Stockfish (reines JavaScript)
// -> eingebaute einfache Engine. Jede Stufe wird nur versucht, wenn die
// vorige nicht innerhalb der Frist antwortet.

import { Chess } from './lib/chess.js';
import { setupCommands, goCommand, parseInfo, pickMove } from './levels.js';

const SOURCES = [
  { kind: 'wasm', url: 'engine/stockfish-19-lite-single.js', label: 'Stockfish 19 (WebAssembly)', timeout: 10000 },
  { kind: 'asm', url: 'engine/stockfish-19-asm.js', label: 'Stockfish 19 (JavaScript, langsamer)', timeout: 20000 },
];

export class EngineController {
  constructor(onStatus = () => {}) {
    this.onStatus = onStatus;
    this.status = { kind: 'loading', label: 'Engine wird geladen …' };
    this.worker = null;
    this.current = null;
    this.ready = this.init();
  }

  setStatus(s) { this.status = s; this.onStatus(s); }

  async init() {
    this.setStatus({ kind: 'loading', label: 'Engine wird geladen …' });
    for (const src of SOURCES) {
      try {
        await this.start(src);
        this.setStatus({ kind: src.kind, label: src.label });
        return;
      } catch (err) {
        console.warn('Engine-Quelle fehlgeschlagen:', src.url, err);
        if (this.worker) { try { this.worker.terminate(); } catch (_) {} this.worker = null; }
      }
    }
    this.setStatus({ kind: 'builtin', label: 'Ersatz-Engine (einfach)' });
  }

  start(src) {
    return new Promise((resolve, reject) => {
      let w;
      try { w = new Worker(src.url); } catch (e) { reject(e); return; }
      this.worker = w;
      const timer = setTimeout(() => reject(new Error('Zeitüberschreitung')), src.timeout);
      w.onerror = (e) => { clearTimeout(timer); reject(e.message || e); };
      w.onmessage = (ev) => {
        const line = typeof ev.data === 'string' ? ev.data : String(ev.data);
        if (line.startsWith('readyok')) {
          clearTimeout(timer);
          w.onmessage = (m) => this.onLine(typeof m.data === 'string' ? m.data : String(m.data));
          w.onerror = (e) => console.error('Engine-Fehler', e);
          resolve();
        } else if (line.startsWith('uciok')) {
          w.postMessage('setoption name Hash value 16');
          w.postMessage('isready');
        }
      };
      w.postMessage('uci');
    });
  }

  onLine(line) {
    const job = this.current;
    if (!job) return;
    if (line.startsWith('info')) {
      if (job.onInfo) job.onInfo(line);
      const i = parseInfo(line);
      if (i) job.cands.set(i.k, i);
    } else if (line.startsWith('bestmove')) {
      this.current = null;
      job.resolve({ best: line.split(' ')[1], cands: [...job.cands.values()] });
    }
  }

  // Bricht eine laufende Suche ab und wartet, bis die Engine frei ist.
  async stop() {
    if (this.current && this.worker) {
      const job = this.current;
      job.cancelled = true;
      this.worker.postMessage('stop');
      await job.promise.catch(() => {});
    }
  }

  async newGame() { await this.ready; await this.stop(); if (this.worker) this.worker.postMessage('ucinewgame'); }

  // Liefert einen Zug in UCI-Schreibweise (etwa "e2e4", "e7e8q") für die Stufe.
  async bestMove(fen, level) {
    await this.ready;
    await this.stop();
    if (!this.worker) return builtinMove(fen, level);
    const job = { cands: new Map(), cancelled: false };
    job.promise = new Promise((resolve) => { job.resolve = resolve; });
    this.current = job;
    for (const c of setupCommands(level)) this.worker.postMessage(c);
    this.worker.postMessage('position fen ' + fen);
    this.worker.postMessage(goCommand(level));
    const res = await job.promise;
    if (job.cancelled) return null;
    return pickMove(res.cands, level) || res.best;
  }
}

// "info … score cp|mate … pv …" -> { cp } oder { mate }, pv, depth (Sicht der Seite am Zug)
export function parseScoreLine(line) {
  if (!line || !line.includes(' pv ') || line.includes('bound') || /multipv [2-9]/.test(line)) return null;
  const cp = /score cp (-?\d+)/.exec(line); const mate = /score mate (-?\d+)/.exec(line);
  if (!cp && !mate) return null;
  const pv = / pv (.+)$/.exec(line)[1].trim().split(/\s+/);
  const d = /depth (\d+)/.exec(line);
  return { ...(cp ? { cp: Number(cp[1]) } : { mate: Number(mate[1]) }), pv, depth: d ? Number(d[1]) : 0 };
}

// Bewertung einer Stellung in voller Stärke (Nachanalyse, Bewertungsleiste).
// onUpdate erhält Zwischenstände je Suchtiefe. Liefert null, wenn die Suche abgebrochen wurde.
EngineController.prototype.analyse = async function analyse(fen, { depth = 13, movetime = 900, onUpdate = null } = {}) {
  await this.ready;
  await this.stop();
  if (!this.worker) return null;
  const job = { cands: new Map(), cancelled: false, last: null };
  job.onInfo = (line) => {
    const r = parseScoreLine(line);
    if (!r) return;
    job.last = r;
    if (onUpdate && !job.cancelled) onUpdate(r);
  };
  job.promise = new Promise((resolve) => { job.resolve = resolve; });
  this.current = job;
  for (const c of ['setoption name UCI_LimitStrength value false', 'setoption name Skill Level value 20', 'setoption name MultiPV value 1']) this.worker.postMessage(c);
  this.worker.postMessage('position fen ' + fen);
  this.worker.postMessage(`go depth ${depth} movetime ${movetime}`);
  const res = await job.promise;
  if (job.cancelled) return null;
  if (!job.last) return res.best && res.best !== '(none)' ? { cp: 0, pv: [res.best], depth: 0 } : null;
  return job.last;
};

// ---- Eingebaute Ersatz-Engine: Materialbewertung mit kleiner Suchtiefe ----
const VAL = { p: 100, n: 310, b: 320, r: 500, q: 900, k: 0 };
function evaluate(c) {
  if (c.isCheckmate()) return -100000;
  if (c.isDraw()) return 0;
  let s = 0;
  for (const row of c.board()) for (const p of row) if (p) {
    const center = /[de][45]/.test(p.square) ? 12 : /[c-f][3-6]/.test(p.square) ? 5 : 0;
    const v = VAL[p.type] + (p.type === 'k' ? 0 : center);
    s += p.color === c.turn() ? v : -v;
  }
  return s;
}
function search(c, depth, alpha, beta) {
  if (depth === 0 || c.isGameOver()) return evaluate(c);
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    const v = -search(c, depth - 1, -beta, -alpha);
    c.undo();
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}
function builtinMove(fen, level) {
  const c = new Chess(fen);
  const depth = level.id >= 3 ? 3 : 2;
  const cands = [];
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    cands.push({ move: m.from + m.to + (m.promotion || ''), score: -search(c, depth - 1, -1e9, 1e9) });
    c.undo();
  }
  return pickMove(cands, { ...level, limitElo: null, keep: level.keep ?? 30, slip: level.slip ?? 0, slipMax: level.slipMax ?? 30 });
}
