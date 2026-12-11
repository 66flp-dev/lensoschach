// LensoSchach – Nachanalyse einer Partie (Abschnitt 6.3)
// Bewertung nach dem Verfahren von Lichess (Quelltext lila/scalachess, Stand Dez. 2026):
// Gewinnchance aus der Stockfish-Bewertung, Ungenauigkeit/Fehler/Patzer ab einem Verlust
// von 0,1/0,2/0,3 auf der Skala −1 … +1 (= 5/10/15 Prozentpunkte Gewinnwahrscheinlichkeit).

import { Chess } from './lib/chess.js';
import { levelById } from './levels.js';
import { germanSan } from './board.js';
import { material } from './tasks.js';
import { EvalBar } from './evalbar.js';
import { detectMotifs } from './motifs.js';
import { openingReport } from './trainer.js';
import { positionFeatures, featureDiff } from './features.js';
import { getSample, explainWithClaude, noteFailure, claudeDisabled } from './claude.js';
import { explainMove } from './explain.js';
import { evalGoals, goalsHtml } from './goals.js';
import { playMove } from './sound.js';

const MATE = 100000;
const CEIL = 1000;
export const DEPTH = 15;
export const MOVETIME = 1200;

// ---------- Rechenkern (ohne Oberfläche, testbar) ----------
export const isMateV = (v) => Math.abs(v) > MATE - 1000;
export const mateIn = (v) => MATE - Math.abs(v);
const toCp = (v) => (isMateV(v) ? Math.sign(v) * CEIL : Math.max(-CEIL, Math.min(CEIL, v)));
export const winningChances = (v) => 2 / (1 + Math.exp(-0.00368208 * toCp(v))) - 1;
export const winPct = (v) => 50 + 50 * winningChances(v);
const pov = (v, c) => (c === 'w' ? v : -v);

// Stockfish-Ergebnis (aus Sicht der Seite am Zug) -> Wert aus Sicht von Weiß
export function whiteValue(res, turn) {
  const v = 'mate' in res ? (res.mate > 0 ? MATE - res.mate : -MATE - res.mate) : res.cp;
  return turn === 'w' ? v : -v;
}

// Urteil über einen Zug der Farbe c: Werte vor und nach dem Zug (Sicht Weiß)
export function judge(prev, next, c) {
  const p = pov(prev, c); const n = pov(next, c);
  const pm = isMateV(p); const nm = isMateV(n);
  if (!pm && !nm) {
    const d = winningChances(p) - winningChances(n);
    return d >= 0.3 ? 'patzer' : d >= 0.2 ? 'fehler' : d >= 0.1 ? 'ungenau' : null;
  }
  if (!pm && nm && n < 0) return p < -999 ? 'ungenau' : p < -700 ? 'fehler' : 'patzer'; // Matt zugelassen
  if (pm && p > 0 && !(nm && n > 0)) { const c2 = nm ? 0 : n; return c2 > 999 ? 'ungenau' : c2 > 700 ? 'fehler' : 'patzer'; } // Matt verpasst
  return null;
}

// Genauigkeit eines Zuges aus der Gewinnwahrscheinlichkeit davor und danach (Sicht des Ziehenden)
export function moveAccuracy(before, after) {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

// Genauigkeit je Seite: Mittel aus volatilitätsgewichtetem und harmonischem Mittel (wie Lichess)
export function gameAccuracy(vals, startTurn) {
  const wps = vals.map(winPct); const n = wps.length;
  if (n < 2) return null;
  const ws = Math.max(2, Math.min(8, Math.floor((n - 1) / 10)));
  const windows = [];
  for (let k = 0; k < Math.min(ws, n) - 2; k++) windows.push(wps.slice(0, ws));
  if (n <= ws) windows.push(wps.slice()); else for (let i = 0; i + ws <= n; i++) windows.push(wps.slice(i, i + ws));
  const std = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, std(w))));
  const per = { w: [], b: [] };
  for (let i = 0; i < n - 1; i++) {
    const color = (i % 2 === 0) === (startTurn === 'w') ? 'w' : 'b';
    const a = color === 'w' ? moveAccuracy(wps[i], wps[i + 1]) : moveAccuracy(100 - wps[i], 100 - wps[i + 1]);
    per[color].push([a, weights[i] ?? 1]);
  }
  const res = {};
  for (const c of ['w', 'b']) {
    const L = per[c]; if (!L.length) { res[c] = null; continue; }
    const wm = L.reduce((s, [a, w]) => s + a * w, 0) / L.reduce((s, [, w]) => s + w, 0);
    const hm = L.length / L.reduce((s, [a]) => s + 1 / Math.max(1, a), 0);
    res[c] = (wm + hm) / 2;
  }
  return res;
}

// Spielbewertung auf der Skala 1 bis 10 mit zwei Nachkommastellen: linear aus der Genauigkeit (0 % → 1,00; 100 % → 10,00)
export const gameScore = (acc) => (acc == null ? null : Math.round((1 + 9 * Math.max(0, Math.min(100, acc)) / 100) * 100) / 100);
export const fmtScore = (x) => (x == null ? '–' : x.toFixed(2).replace('.', ','));

// Wert einer Endstellung (Matt, Patt, Remis nach Regel) oder null
export function terminalValue(c) {
  if (c.isCheckmate()) return c.turn() === 'w' ? -MATE : MATE;
  if (c.isStalemate() || c.isInsufficientMaterial() || c.isThreefoldRepetition() || c.isDrawByFiftyMoves()) return 0;
  return null;
}

// Partie in Stellungen zerlegen
export function gamePositions(game) {
  const c = new Chess(game.startFen);
  const fens = [c.fen()]; const moves = [];
  for (const san of game.moves) {
    let m; try { m = c.move(san); } catch (_) { break; }
    moves.push({ san: m.san, uci: m.from + m.to + (m.promotion || ''), color: m.color, from: m.from, to: m.to, piece: m.piece, flags: m.flags, captured: m.captured });
    fens.push(c.fen());
  }
  // Endstellung ohne Engine bewerten, wenn die Partie dort regelgerecht endet
  let terminal = null;
  if (c.isCheckmate()) terminal = c.turn() === 'w' ? -MATE : MATE;
  else if (c.isStalemate() || c.isInsufficientMaterial() || c.isThreefoldRepetition() || c.isDrawByFiftyMoves()) terminal = 0;
  return { fens, moves, terminal };
}

// Analyse aller Stellungen; ruft onStep nach jeder Stellung auf. Liefert false bei Abbruch.
export async function runAnalysis(engine, P, rec, { onStep = () => {}, isCancelled = () => false } = {}) {
  const n = P.fens.length;
  for (let i = 0; i < n; i++) {
    if (rec.vals[i] !== undefined && rec.vals[i] !== null) continue;
    if (i === n - 1 && P.terminal !== null) { rec.vals[i] = P.terminal; rec.pv[i] = []; onStep(i); continue; }
    const res = await engine.analyse(P.fens[i], { depth: DEPTH, movetime: MOVETIME });
    if (isCancelled()) return false;
    if (!res) return null;
    const turn = P.fens[i].split(' ')[1];
    rec.vals[i] = whiteValue(res, turn);
    rec.pv[i] = res.pv || [];
    rec.depthMin = Math.min(rec.depthMin ?? 99, res.depth || 0);
    onStep(i);
  }
  rec.done = true;
  return true;
}

// ---------- Texte ----------
const GLYPH = { ungenau: '?!', fehler: '?', patzer: '??' };
const LABEL = { ungenau: 'Ungenauigkeit', fehler: 'Fehler', patzer: 'Patzer' };
function claudeBoxInner(st) {
  if (st.err) return `<p class="claude-err">${esc(st.err)}</p>`;
  const head = '<p class="claude-head">Erklärung von Claude <span>auf Grundlage der Engine-Daten</span></p>';
  if (st.busy && !st.text) return head + '<p class="empty">Claude schreibt …</p>';
  const warn = st.warn && st.warn.length ? `<p class="claude-warn">Achtung: Claude nennt ${st.warn.length === 1 ? 'den Zug' : 'die Züge'} ${esc(st.warn.join(', '))}, ${st.warn.length === 1 ? 'der' : 'die'} nicht aus der Engine-Analyse ${st.warn.length === 1 ? 'stammt' : 'stammen'}. Im Zweifel gilt die Engine.</p>` : '';
  return head + `<p>${esc(st.text)}</p>` + warn;
}
export function claudeError(err) {
  if (err && err.code === 'not_granted') return 'Ohne Zustimmung bleibt es bei den Erklärungen der App.';
  if (err && err.code === 'rate_limited') return 'Gerade zu viele Anfragen an Claude – bitte später noch einmal versuchen.';
  if (err && err.code === 'unavailable') return 'Claude ist hier nicht verfügbar – es bleibt bei den Erklärungen der App.';
  return 'Claude ist gerade nicht erreichbar – es bleibt bei den Erklärungen der App.';
}
export { claudeBoxInner };

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function fmtEval(v) {
  if (isMateV(v)) { const n = mateIn(v); return n === 0 ? 'Matt' : (v > 0 ? 'M' : '−M') + n; } // M3 = Weiß setzt in 3 Zügen matt
  const x = v / 100; const s = Math.abs(x).toFixed(1).replace('.', ',');
  return x >= 0.05 ? '+' + s : x <= -0.05 ? '−' + s : '0,0';
}
export function evalWords(v) {
  if (isMateV(v)) {
    const n = mateIn(v);
    if (n === 0) return v > 0 ? 'Schwarz ist mattgesetzt' : 'Weiß ist mattgesetzt';
    return `${v > 0 ? 'Weiß' : 'Schwarz'} setzt in ${n} ${n === 1 ? 'Zug' : 'Zügen'} matt`;
  }
  const t = Math.round(Math.abs(v) / 10); const side = v > 0 ? 'Weiß' : 'Schwarz'; // in Zehnteln, passend zur angezeigten Zahl
  if (t <= 4) return 'ausgeglichen';
  if (t <= 14) return `${side} steht etwas besser`;
  if (t <= 29) return `${side} steht deutlich besser`;
  return `${side} steht auf Gewinn`;
}

// Zugfolge ab einer Stellung in deutscher Notation, mit Zugnummern
export function lineText(fen, ucis, max = 6) {
  const c = new Chess(fen); let no = Number(fen.split(' ')[5]) || 1; const out = [];
  for (const u of ucis.slice(0, max)) {
    let m; try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch (_) { break; }
    if (m.color === 'w') out.push(`${no}. ${germanSan(m.san)}`);
    else { out.push((out.length ? '' : `${no}. … `) + germanSan(m.san)); no++; }
  }
  return out.join(' ');
}
const lossWords = (d) => (d >= 8 ? 'die Dame' : d >= 5 ? 'einen Turm' : d >= 3 ? 'eine Figur' : d >= 2 ? 'zwei Bauerneinheiten' : 'einen Bauern');

// Materialverlust des Ziehenden nach der besten Antwort (höchstens sechs Halbzüge, endet nach eigenem Zug)
// Liefert den Verlust und die Zahl der Halbzüge, nach denen er feststeht.
function materialLoss(fen, pv, color) {
  if (!pv?.length) return { lost: 0, plies: 0 };
  const c = new Chess(fen); const start = material(c, color);
  let res = { lost: 0, plies: 0 }; let len = 0;
  for (const u of pv.slice(0, 6)) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch (_) { break; }
    len++;
    if (len % 2 === 0 || len === pv.length) res = { lost: Math.max(0, start - material(c, color)), plies: len };
  }
  return res;
}

// ---------- Oberfläche ----------
export class Analysis {
  constructor({ store, newBoard, getEngine, claudeOn = () => true }) {
    Object.assign(this, { store, getEngine, claudeOn });
    this.claudeOk = false; this.cl = null;
    getSample().then((s) => { this.claudeOk = !!s; if (s && this.P) this.renderPly(); });
    this.$ = (s) => document.querySelector(s);
    this.board = newBoard(this.$('#an-board'), {});
    this.board.setInteractive(false);
    this.bar = new EvalBar(this.$('#an-evalbar'));
    this.ply = 0; this.alt = false; this.token = 0;
    this.showArrow = store.get('lenso.anArrow', true);
    this.showBar = store.get('lenso.anBar', true);
    this.bind();
  }

  bind() {
    const $ = this.$;
    $('#an-sheet').addEventListener('click', (e) => { const b = e.target.closest('[data-ply]'); if (b) this.go(Number(b.dataset.ply)); });
    $('#an-moments').addEventListener('click', (e) => { const b = e.target.closest('[data-ply]'); if (b) { this.go(Number(b.dataset.ply)); this.$('#an-board').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
    $('#an-graph').addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect(); const n = this.P.fens.length - 1;
      this.go(Math.round(((e.clientX - r.left) / r.width) * n));
    });
    document.querySelector('#view-analyse .navbtns').addEventListener('click', (e) => {
      const b = e.target.closest('[data-an]'); if (!b) return;
      const n = this.P.fens.length - 1;
      this.go({ first: 0, prev: this.ply - 1, next: this.ply + 1, last: n }[b.dataset.an]);
    });
    $('#an-comment').addEventListener('click', (e) => {
      if (e.target.closest('[data-alt]')) { this.alt = !this.alt; this.renderPly(); }
      if (e.target.closest('[data-claude]')) this.askClaude(this.ply);
    });
    for (const id of ['#an-comment', '#an-moments']) $(id).addEventListener('click', (e) => { const l = e.target.closest('[data-lesson]'); if (l && this.onLesson) { e.stopPropagation(); this.onLesson(l.dataset.lesson); } });
    $('#an-feat').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-feat]'); if (!btn) return;
      const sqs = btn.dataset.feat ? btn.dataset.feat.split(',') : [];
      const same = this.mark && this.mark.key === btn.dataset.key && this.mark.ply === this.ply;
      this.mark = same || !sqs.length ? null : { key: btn.dataset.key, ply: this.ply, sqs };
      this.renderPly();
    });
    $('#an-feat').addEventListener('toggle', (e) => { if (e.target.matches('details')) this.store.set('lenso.anFeat', e.target.open); }, true);
    $('#an-arrow').checked = this.showArrow;
    $('#an-arrow').onchange = (e) => { this.showArrow = e.target.checked; this.store.set('lenso.anArrow', this.showArrow); this.renderPly(); };
    $('#an-flip').onclick = () => { this.board.flip(); this.renderBar(); };
    $('#an-bar-switch').onclick = () => this.setBar(!this.showBar);
    this.setBar(this.showBar);
  }

  // Bewertungsleiste in der Auswertung ein- und ausblenden (eigene Einstellung, unabhängig von der Partie)
  setBar(on) {
    this.showBar = on;
    this.store.set('lenso.anBar', on);
    this.$('#an-bar-switch').setAttribute('aria-checked', String(on));
    this.$('#view-analyse .an-boardrow').classList.toggle('no-eval', !on);
  }

  key(game) { return game.startFen + '|' + game.moves.join(' '); }

  open(game) {
    this.token++;
    this.game = game;
    this.P = gamePositions(game);
    const cache = this.store.get('lenso.analysis', {});
    const c = cache[game.id];
    this.rec = c && c.key === this.key(game) ? c : { key: this.key(game), vals: [], pv: [], done: false, date: Date.now() };
    this.store.set('lenso.analysis.open', game);
    this.ply = this.P.fens.length - 1; this.alt = false; this.mcache = new Map();
    this.board.setOrientation(game.color);
    const lv = game.level ? levelById(game.level).name : '';
    const res = { sieg: 'gewonnen', niederlage: 'verloren', remis: 'remis' }[game.outcome] || '';
    const h = game.headers || {};
    this.$('#an-kicker').textContent = game.source === 'pgn'
      ? `Importierte Partie · ${h.White || 'Weiß'} – ${h.Black || 'Schwarz'} · du mit ${game.color === 'w' ? 'Weiß' : 'Schwarz'}`
      : `${new Date(game.date || game.id).toLocaleDateString('de-DE')} · Du mit ${game.color === 'w' ? 'Weiß' : 'Schwarz'} gegen Stufe ${game.level}${lv ? ' (' + lv + ')' : ''}`;
    this.$('#an-result').textContent = `${game.result === '*' ? 'ohne Ergebnis' : game.result}${res ? ' – ' + res : ''}${game.reason ? ' (' + game.reason + ')' : ''} · ${Math.ceil(this.P.moves.length / 2)} Züge`;
    this.renderAll();
    if (!this.rec.done) this.run();
  }

  async run() {
    const token = this.token; const n = this.P.fens.length;
    const engine = this.getEngine();
    this.$('#an-status').textContent = 'Stockfish wird geladen …';
    await engine.ready;
    if (token !== this.token) return;
    let pending = false;
    const ok = await runAnalysis(engine, this.P, this.rec, {
      isCancelled: () => token !== this.token,
      onStep: () => {
        const k = this.rec.vals.filter((v) => v !== undefined && v !== null).length;
        this.$('#an-progress').style.width = `${(k / n) * 100}%`;
        this.$('#an-status').textContent = `Stockfish wertet aus … Stellung ${k} von ${n}`;
        if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; if (token === this.token) this.renderAll(); }); }
      },
    });
    if (token !== this.token) return;
    if (ok === null) { this.$('#an-status').textContent = 'Für die Auswertung wird Stockfish gebraucht; die Engine konnte nicht geladen werden.'; return; }
    if (ok) {
      const cache = this.store.get('lenso.analysis', {});
      cache[this.game.id] = this.rec;
      const ids = Object.keys(cache).sort((a, b) => (cache[b].date || 0) - (cache[a].date || 0)).slice(0, 20);
      this.store.set('lenso.analysis', Object.fromEntries(ids.map((i) => [i, cache[i]])));
      this.addToReview();
      this.renderAll();
    }
  }

  stop() { this.token++; }

  // ---------- Auswertung der Daten ----------
  info(k) { // Zug k (1 … n): Urteil und Werte, sofern ausgewertet
    const m = this.P.moves[k - 1]; const v = this.rec.vals;
    if (!m || v[k - 1] == null || v[k] == null) return { m, ready: false };
    const prev = v[k - 1]; const next = v[k];
    const best = this.rec.pv[k - 1]?.[0];
    const j = judge(prev, next, m.color);
    const wb = winPct(pov(prev, m.color)); const wa = winPct(pov(next, m.color));
    return { m, ready: true, prev, next, best, j, isBest: best === m.uci, loss: Math.max(0, wb - wa), acc: moveAccuracy(wb, wa) };
  }

  moveNo(k) { const f = this.P.fens[k - 1].split(' '); return `${f[5]}.${f[1] === 'b' ? ' …' : ''}`; }
  moveName(k) { return `${this.moveNo(k)} ${germanSan(this.P.moves[k - 1].san)}`; }

  summary() {
    const out = { w: { ungenau: 0, fehler: 0, patzer: 0 }, b: { ungenau: 0, fehler: 0, patzer: 0 } };
    for (let k = 1; k <= this.P.moves.length; k++) { const I = this.info(k); if (I.ready && I.j) out[I.m.color][I.j]++; }
    return out;
  }

  // ---------- Darstellung ----------
  renderAll() { this.renderSummary(); this.renderOpening(); this.renderMoments(); this.renderSheet(); this.renderGraph(); this.renderPly(); }

  // Motive eines Zuges: was die beste Fortsetzung geboten hätte und was die Widerlegung nutzt
  motifsOf(k) {
    this.mcache = this.mcache || new Map();
    if (this.mcache.has(k)) return this.mcache.get(k);
    const P = this.P; const pvB = this.rec.pv[k - 1]; const pvA = this.rec.pv[k];
    const r = { missed: pvB?.length ? detectMotifs(P.fens[k - 1], pvB)[0] || null : null, refute: pvA?.length ? detectMotifs(P.fens[k], pvA)[0] || null : null };
    if (this.rec.done) this.mcache.set(k, r);
    return r;
  }
  chip(m) { return m ? `<button type="button" class="chip motif" ${m.lesson ? `data-lesson="${m.lesson}"` : 'disabled'}>${esc(m.label)}${m.lesson ? ' – zur Lektion' : ''}</button>` : ''; }

  // Eröffnungsbilanz (F430) der ersten zehn eigenen Züge
  renderOpening() {
    const el = this.$('#an-opening');
    const r = openingReport(this.P.moves, this.game.color, this.P.fens[0]);
    // Theorieabgleich mit dem Repertoire (F294); einmal je Partie berechnet
    if (this.theoryFor !== this.game.id || !this.theoryHtml) { this.theoryHtml = this.theory ? this.theory(this.game) : ''; this.theoryFor = this.game.id; }
    const item = (ok, text) => `<li class="${ok ? 'ok' : 'no'}"><span aria-hidden="true">${ok ? '✓' : '✗'}</span> ${text}</li>`;
    const gl = this.game.goals ? evalGoals(this.game.goals, this.game) : [];
    const task = gl.length ? `<h2 class="sub">Auftrag der Themenpartie</h2><p class="fine">${esc(this.game.task || '')}</p>${goalsHtml(gl, esc)}` : '';
    const html = task + (r ? `<h2 class="sub">Deine Eröffnung</h2><ul class="checklist">
      ${item(r.developed >= 3, `Leichtfiguren entwickelt: ${r.developed} von 4`)}
      ${item(!!r.castled, r.castled ? `Rochiert im ${r.castled}. Zug` : 'Nicht rochiert in den ersten zehn Zügen')}
      ${item(r.center, r.center ? 'Zentrum mit einem Bauern besetzt' : 'Kein Zentrumsbauer auf d4/e4 bzw. d5/e5')}
      ${item(!r.earlyQueen, r.earlyQueen ? 'Dame schon in den ersten fünf Zügen gezogen' : 'Dame nicht zu früh gezogen')}</ul>` : '') + (this.theoryHtml || '');
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  // Eigene Fehler und Patzer in die Wiederholungsliste übernehmen (Üben → Meine Fehler)
  addToReview() {
    const list = this.store.get('lenso.review', []);
    const have = new Set(list.map((x) => x.id));
    for (let k = 1; k <= this.P.moves.length; k++) {
      const I = this.info(k);
      if (!I.ready || I.m.color !== this.game.color || !(I.j === 'fehler' || I.j === 'patzer') || !I.best) continue;
      const id = `${this.game.id}-${k}`; if (have.has(id)) continue;
      const mo = this.motifsOf(k);
      list.push({ id, fen: this.P.fens[k - 1], val: I.prev, best: I.best, played: I.m.uci, playedSan: germanSan(I.m.san), j: I.j,
        motif: mo.missed?.id || null, date: this.game.date || this.game.id, due: Date.now(), interval: 0, streak: 0 });
    }
    this.store.set('lenso.review', list.slice(-150));
  }

  renderSummary() {
    const done = this.rec.done; const s = this.summary(); const me = this.game.color; const opp = me === 'w' ? 'b' : 'w';
    const acc = done ? gameAccuracy(this.rec.vals, this.P.fens[0].split(' ')[1]) : null;
    const row = (label, c) => `<tr><th scope="row">${label}</th><td class="num">${acc && acc[c] != null ? Math.round(acc[c]) + ' %' : '…'}</td><td class="num j-ungenau">${s[c].ungenau}</td><td class="num j-fehler">${s[c].fehler}</td><td class="num j-patzer">${s[c].patzer}</td></tr>`;
    const sc = acc ? { me: gameScore(acc[me]), opp: gameScore(acc[opp]) } : null;
    const scEl = this.$('#an-score');
    if (scEl) {
      scEl.hidden = !sc || sc.me == null;
      if (sc && sc.me != null) {
        scEl.innerHTML = `<span class="an-score-label">Spielbewertung</span> <strong>${fmtScore(sc.me)}</strong> <span class="an-score-of">von 10</span><span class="fine">Computer: ${fmtScore(sc.opp)} · berechnet aus der Genauigkeit deiner Züge (100 % = 10,00; 0 % = 1,00)</span>`;
        if (this.onScore) this.onScore(this.game.id, sc);
      }
    }
    this.$('#an-summary').innerHTML = `<thead><tr><th></th><th class="num">Genauigkeit</th><th class="num" title="Ungenauigkeiten">?!</th><th class="num" title="Fehler">?</th><th class="num" title="Patzer">??</th></tr></thead>
      <tbody>${row('Du', me)}${row('Computer', opp)}</tbody>`;
    if (done) {
      this.$('#an-progress').style.width = '100%';
      this.$('#an-status').textContent = `Ausgewertet mit Stockfish 19, Suchtiefe bis ${DEPTH} Halbzüge.`;
    }
  }

  renderMoments() {
    const me = this.game.color; const list = [];
    for (let k = 1; k <= this.P.moves.length; k++) {
      const I = this.info(k);
      if (I.ready && I.j && I.m.color === me) list.push({ k, j: I.j, loss: I.loss + (I.j === 'patzer' ? 100 : I.j === 'fehler' ? 50 : 0) });
    }
    const top = list.sort((a, b) => b.loss - a.loss).slice(0, 5).sort((a, b) => a.k - b.k);
    const el = this.$('#an-moments');
    if (!this.rec.done && !top.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<h2 class="sub">Deine Schlüsselmomente</h2>` + (top.length
      ? `<ul class="moments">${top.map(({ k, j }) => { const mo = this.motifsOf(k); const tag = mo.missed && mo.missed.id !== 'matt' ? ` · verpasst: ${esc(mo.missed.label)}` : mo.refute ? ` · ${esc(mo.refute.label)} zugelassen` : ''; return `<li><button type="button" class="moment j-${j}" data-ply="${k}"><span class="glyph">${GLYPH[j]}</span><span><b>${esc(this.moveName(k))}</b> ${LABEL[j]}${tag}</span></button></li>`; }).join('')}</ul>`
      : '<p class="empty">Keine Ungenauigkeit, kein Fehler, kein Patzer – stark gespielt!</p>');
  }

  renderSheet() {
    const P = this.P; const startBlack = P.fens[0].split(' ')[1] === 'b';
    let no = Number(P.fens[0].split(' ')[5]) || 1; const rows = [];
    let k = 1;
    if (startBlack && P.moves.length) { rows.push([no, null, 1]); k = 2; no++; }
    for (; k <= P.moves.length; k += 2, no++) rows.push([no, k, k + 1 <= P.moves.length ? k + 1 : null]);
    const cell = (k2) => {
      if (k2 === null) return '<td></td>';
      const I = this.info(k2);
      const cls = I.ready && I.j ? 'j-' + I.j : I.ready && I.isBest ? 'j-best' : '';
      return `<td><button type="button" data-ply="${k2}" class="${cls} ${k2 === this.ply ? 'cur' : ''}">${esc(germanSan(P.moves[k2 - 1].san))}${I.ready && I.j ? `<sup>${GLYPH[I.j]}</sup>` : ''}</button></td>`;
    };
    this.$('#an-sheet').innerHTML = rows.map(([n, a, b]) => `<tr><td>${n}.</td>${a === null ? '<td>…</td>' : cell(a)}${cell(b)}</tr>`).join('')
      + `<tr class="res"><td colspan="3">${esc(this.game.result)}</td></tr>`;
  }

  renderGraph() {
    const v = this.rec.vals; const n = this.P.fens.length - 1; const W = Math.max(n, 1); const H = 100;
    const pts = []; for (let i = 0; i <= n; i++) if (v[i] != null) pts.push([i, 100 - winPct(v[i])]);
    const x = (i) => (i / W) * 100;
    let s = `<rect x="0" y="0" width="100" height="${H}" class="g-bg"/>`;
    if (pts.length) {
      const line = pts.map(([i, y]) => `${x(i).toFixed(2)},${y.toFixed(2)}`).join(' ');
      s += `<polygon class="g-area" points="${x(pts[0][0]).toFixed(2)},${H} ${line} ${x(pts[pts.length - 1][0]).toFixed(2)},${H}"/>`;
      s += `<polyline class="g-line" points="${line}"/>`;
    }
    s += `<line x1="0" y1="50" x2="100" y2="50" class="g-mid"/>`;
    for (let k = 1; k <= n; k++) {
      const I = this.info(k);
      if (I.ready && I.j && I.j !== 'ungenau') s += `<line x1="${x(k)}" y1="0" x2="${x(k)}" y2="${H}" class="g-mark j-${I.j}"/>`;
    }
    s += `<line x1="${x(this.ply)}" y1="0" x2="${x(this.ply)}" y2="${H}" class="g-cur"/>`;
    const g = this.$('#an-graph');
    g.innerHTML = s;
    g.setAttribute('aria-label', 'Bewertungskurve: oben Vorteil Weiß, unten Vorteil Schwarz. Klicken springt zum Zug.');
  }

  renderBar() {
    const v = this.rec.vals[this.alt ? this.ply - 1 : this.ply];
    this.bar.set(v ?? null, { orientation: this.board.opts.orientation });
    this.$('#an-evaltext').textContent = v == null ? '…' : fmtEval(v);
  }

  go(k) {
    const n = this.P.fens.length - 1;
    if (k === this.ply + 1 && k <= n) playMove(this.P.moves[k - 1]);
    this.ply = Math.max(0, Math.min(n, k)); this.alt = false;
    this.renderPly();
    this.$('#an-sheet .cur')?.classList.remove('cur');
    const b = this.$(`#an-sheet [data-ply="${this.ply}"]`);
    if (b) {
      b.classList.add('cur');
      const wrap = b.closest('.sheet-wrap'); const wr = wrap.getBoundingClientRect(); const br = b.getBoundingClientRect();
      if (br.top < wr.top + 34 || br.bottom > wr.bottom) wrap.scrollTop += br.top - wr.top - wrap.clientHeight / 2;
    }
    this.renderGraph();
  }

  renderPly() {
    const P = this.P; const k = this.ply; const b = this.board;
    const I = k > 0 ? this.info(k) : null;
    const alt = this.alt && I && I.ready && I.j && I.best;
    const fen = alt ? P.fens[k - 1] : P.fens[k];
    b.setPosition(fen, { animate: true });
    const c = new Chess(fen);
    const check = c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() })[0] : null;
    const marks = this.mark && this.mark.ply === k && !alt ? this.mark.sqs : undefined;
    if (alt) {
      b.setHighlights({ check });
      b.setArrows([[I.m.from, I.m.to, 'bad'], [I.best.slice(0, 2), I.best.slice(2, 4)]]);
    } else {
      const m = k > 0 ? P.moves[k - 1] : null;
      b.setHighlights({ last: m ? [m.from, m.to] : null, check, marks, ...(I?.ready && I.j ? { bad: m.to } : {}) });
      const nb = this.rec.pv[k]?.[0];
      b.setArrows(this.showArrow && nb && k < P.fens.length ? [[nb.slice(0, 2), nb.slice(2, 4)]] : []);
    }
    this.renderBar();
    this.$('#an-comment').innerHTML = this.comment(k, I, alt);
    this.$('#an-feat').innerHTML = this.featBlock(k);
  }

  // Stellungsmerkmale der gezeigten Stellung (F420); Klick markiert die Felder am Brett
  featBlock(k) {
    const P = this.P; const fen = P.fens[k]; const me = this.game.color;
    const F = positionFeatures(fen);
    const who = (side) => (side === me ? 'bei dir' : 'beim Computer');
    const sign = { plus: '+', minus: '−', info: '·' };
    const li = (f) => {
      const key = (f.side || '-') + f.key; const on = this.mark && this.mark.ply === k && this.mark.key === key;
      return `<li class="f-${f.kind}"><button type="button" data-feat="${f.squares.join(',')}" data-key="${esc(key)}" aria-pressed="${on ? 'true' : 'false'}"><span class="sg" aria-hidden="true">${sign[f.kind]}</span>${esc(f.text)}</button></li>`;
    };
    const col = (title, list) => `<div><h4>${title}</h4>${list.length ? `<ul>${list.map(li).join('')}</ul>` : '<p class="none">nichts Auffälliges</p>'}</div>`;
    let neu = '';
    if (k > 0) {
      const d = featureDiff(P.fens[k - 1], fen);
      const items = d.added.map((f) => (f.side ? `${f.text} (${who(f.side)})` : f.text));
      if (items.length) neu = `<p class="feat-new"><b>Neu durch ${esc(this.moveName(k))}:</b> ${esc(items.join('; '))}.</p>`;
    }
    const n = F.w.length + F.b.length + F.open.length;
    const open = this.store.get('lenso.anFeat', false);
    const lines = F.open.length ? `<div class="feat-cols" style="grid-template-columns:1fr"><div><h4>Linien</h4><ul>${F.open.map(li).join('')}</ul></div></div>` : '';
    return `<details class="an-feat"${open ? ' open' : ''}><summary>Stellungsmerkmale${n ? ` (${n})` : ''}</summary>${neu}
      <div class="feat-cols">${col(me === 'w' ? 'Du (Weiß)' : 'Du (Schwarz)', F[me])}${col(me === 'w' ? 'Computer (Schwarz)' : 'Computer (Weiß)', F[me === 'w' ? 'b' : 'w'])}</div>${lines}
      <p class="fine">Merkmale beschreiben die Stellung, sie bewerten sie nicht: Ob ein Isolani schwach oder ein Läuferpaar stark ist, hängt von der Stellung ab. Tippe auf ein Merkmal, um die Felder am Brett zu sehen.</p></details>`;
  }

  comment(k, I, alt) {
    const P = this.P; const me = this.game.color;
    if (k === 0) {
      const v = this.rec.vals[0];
      return `<p class="an-judge">Ausgangsstellung</p><p>Mit › oder der Pfeiltaste gehst du Zug für Zug durch die Partie. Grüner Pfeil: der beste Zug laut Engine in der gezeigten Stellung.</p>${v != null ? `<p class="an-eval">Bewertung ${fmtEval(v)} · ${evalWords(v)}</p>` : ''}`;
    }
    const name = esc(this.moveName(k));
    if (!I.ready) return `<p class="an-judge">${name}</p><p class="empty">Wird noch ausgewertet …</p>`;
    const mine = I.m.color === me;
    const parts = [];
    let head;
    if (I.j) head = `<p class="an-judge j-${I.j}"><span class="glyph">${GLYPH[I.j]}</span> ${LABEL[I.j]}${mine ? '' : ' des Computers'}</p>`;
    else if (I.isBest) head = '<p class="an-judge j-best">Bester Zug</p>';
    else head = `<p class="an-judge">Guter Zug</p>`;
    const nextIsMateAgainst = isMateV(pov(I.next, I.m.color)) && pov(I.next, I.m.color) < 0 && mateIn(I.next) > 0;
    if (mateIn(I.next) === 0 && isMateV(I.next)) parts.push('Schachmatt.');
    if (I.j) {
      const bestName = I.best ? lineText(P.fens[k - 1], [I.best], 1) : '';
      const prevMate = isMateV(pov(I.prev, I.m.color)) && pov(I.prev, I.m.color) > 0;
      if (prevMate) parts.push(`Hier gab es ein Matt in ${mateIn(I.prev)}: ${esc(lineText(P.fens[k - 1], this.rec.pv[k - 1], 2 * mateIn(I.prev) - 1))}.`);
      const reply = this.rec.pv[k];
      if (prevMate || nextIsMateAgainst) {
        if (!prevMate && bestName) parts.push(`Besser war ${esc(bestName)} (Bewertung ${fmtEval(I.prev)} statt ${fmtEval(I.next)}).`);
        if (nextIsMateAgainst && reply?.length) parts.push(`${mine ? 'Danach kann dich der Computer' : 'Danach konntest du'} in ${mateIn(I.next)} ${mateIn(I.next) === 1 ? 'Zug' : 'Zügen'} mattsetzen: ${esc(lineText(P.fens[k], reply, 2 * mateIn(I.next) - 1))}.`);
      } else {
        // Ausführliche Erklärung: was der Zug preisgibt, was der Gegner antwortet, wozu der bessere Zug dient
        let ex = [];
        try { ex = explainMove({ prevFen: P.fens[k - 1], played: I.m.uci, best: I.best, afterPv: reply || [], beforeV: I.prev, afterV: I.next, color: I.m.color, who: mine ? 'du' : 'computer' }); } catch (e) { ex = []; }
        if (!ex.length && bestName) ex = [`Besser war ${bestName} (Bewertung ${fmtEval(I.prev)} statt ${fmtEval(I.next)}).`];
        parts.push(ex.map(esc).join(' '));
      }
      if (mine && k >= 2) { const Ip = this.info(k - 1); if (Ip.ready && (Ip.j === 'fehler' || Ip.j === 'patzer')) parts.push(`Der Computer hatte zuvor ${Ip.j === 'patzer' ? 'gepatzt' : 'einen Fehler gemacht'} – diese Chance ist ungenutzt geblieben.`); }
    } else if (I.isBest) {
      parts.push(mine ? 'Genau den Zug hätte auch die Engine gespielt.' : '');
    } else if (I.best) {
      parts.push(`Die Engine bevorzugt ${esc(lineText(P.fens[k - 1], [I.best], 1))}; der Unterschied ist gering.`);
    }
    let chips = '';
    if (I.j) {
      const mo = this.motifsOf(k);
      if (mine) {
        if (mo.missed && mo.missed.id !== 'matt') parts.push(`Verpasst – ${esc(mo.missed.text)}`);
        if (mo.refute && mo.refute.id !== 'matt') parts.push(`Die Widerlegung – ${esc(mo.refute.text)}`);
        chips = this.chip(mo.missed) + (mo.refute && mo.refute.id !== mo.missed?.id ? this.chip(mo.refute) : '');
      } else if (mo.refute) {
        if (mo.refute.id !== 'matt') parts.push(`Deine Chance – ${esc(mo.refute.text)}`);
        chips = this.chip(mo.refute);
      }
      if (!mo.missed && !mo.refute && mine) {
        const lost = this.rec.pv[k]?.length ? materialLoss(P.fens[k], this.rec.pv[k], I.m.color).lost : 0;
        parts.push(lost >= 1 ? 'Kein Standardmotiv erkannt: eine taktische Möglichkeit des Gegners übersehen.' : 'Kein taktisches Motiv: Der Zug verschlechtert die Stellung, ohne sofort Material zu kosten.');
      }
    }
    const altBtn = I.j && I.best ? `<button class="btn small" type="button" data-alt>${alt ? 'Zurück zur Stellung nach dem Zug' : 'Besseren Zug am Brett zeigen'}</button>` : '';
    const altNote = alt ? '<p class="fine">Rot: gespielter Zug · Grün: besserer Zug</p>' : '';
    const body = parts.filter(Boolean).join(' ');
    const chipRow = chips ? `<div class="chips">${chips}</div>` : '';
    return `${head}<p><strong>${name}</strong> <span class="who">${mine ? 'dein Zug' : 'Computer'}</span></p>${body ? `<p>${body}</p>` : ''}
      ${chipRow}<p class="an-eval">Bewertung danach ${fmtEval(I.next)} · ${evalWords(I.next)}</p>${altNote}${altBtn}${this.claudeBlock(k)}`;
  }

  // ---------- Erklärung durch Claude (F460) ----------
  claudeKey(k) { return `${this.game.id}:${k}`; }
  claudeBlock(k) {
    if (!this.claudeOk || !this.claudeOn() || claudeDisabled()) return '';
    const st = this.cl && this.cl.key === this.claudeKey(k) ? this.cl : null;
    if (!st) return '<button class="btn small claude-btn" type="button" data-claude>Claude erklären lassen</button>';
    return `<div class="claude-box" id="an-claude">${claudeBoxInner(st)}</div>`;
  }
  claudeData(k) {
    const P = this.P; const I = this.info(k); const fen = P.fens[k - 1]; const color = I.m.color;
    const mine = color === this.game.color;
    const pv0 = this.rec.pv[k - 1] || []; const pv1 = this.rec.pv[k] || [];
    const mo = this.motifsOf(k);
    let rules = [];
    if (I.j) { try { rules = explainMove({ prevFen: fen, played: I.m.uci, best: I.best, afterPv: pv1, beforeV: I.prev, afterV: I.next, color, who: mine ? 'du' : 'computer' }); } catch (_) { rules = []; } }
    const F = positionFeatures(P.fens[k]);
    const features = [...F.w.map((f) => 'Weiß: ' + f.text), ...F.b.map((f) => 'Schwarz: ' + f.text), ...F.open.map((f) => f.text)];
    return {
      key: this.claudeKey(k), fen, side: color === 'w' ? 'Weiß' : 'Schwarz', mover: mine ? 'du' : 'computer',
      played: this.moveName(k),
      best: I.best && I.best !== I.m.uci ? lineText(fen, [I.best], 1) : '',
      bestLine: pv0.length ? lineText(fen, pv0, 6) : '',
      replyLine: pv1.length ? lineText(P.fens[k], pv1, 6) : '',
      verdict: I.j ? LABEL[I.j] : I.isBest ? 'bester Zug' : 'guter Zug',
      evalBefore: fmtEval(pov(I.prev, color)), evalAfter: fmtEval(pov(I.next, color)),
      winBefore: Math.round(winPct(pov(I.prev, color))), winAfter: Math.round(winPct(pov(I.next, color))),
      motifs: [mo.missed && `verpasst – ${mo.missed.text}`, mo.refute && `Widerlegung – ${mo.refute.text}`].filter(Boolean),
      rules, features,
    };
  }
  async askClaude(k) {
    const I = this.info(k); if (!I || !I.ready) return;
    const key = this.claudeKey(k);
    if (this.cl && this.cl.key === key && this.cl.busy) return;
    this.cl = { key, busy: true, text: '' };
    this.renderPly();
    const paint = () => { const el = document.getElementById('an-claude'); if (el && this.cl && this.cl.key === key) el.innerHTML = claudeBoxInner(this.cl); };
    try {
      const r = await explainWithClaude(this.claudeData(k), { onText: (t) => { if (this.cl?.key === key) { this.cl.text = t; paint(); } } });
      if (this.cl?.key === key) this.cl = { key, text: r.text, warn: r.warn };
    } catch (err) {
      noteFailure(err);
      if (this.cl?.key === key) this.cl = { key, err: claudeError(err) };
    }
    paint();
  }
}
