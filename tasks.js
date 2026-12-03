// LensoSchach – Übungsformen (Abschnitt 5.2)
// move (F200), line (F210), mark (F220), play (F230), choice (F240).
// Lichess-Aufgaben werden als "line" mit vorausgehendem Gegnerzug abgebildet.

import { Chess } from './lib/chess.js';
import { germanSan } from './board.js';
import { judge, whiteValue } from './analysis.js';
import { play, playMove } from './sound.js';

export const EXERCISE_LEVEL = { id: 0, name: 'Übung', multipv: 1, depth: 12, keep: 0, slip: 0, slipMax: 0, minTime: 450 };

export const THEME_DE = {
  fork: 'Gabel', pin: 'Fesselung', skewer: 'Spieß', discoveredAttack: 'Abzugsangriff', doubleCheck: 'Doppelschach',
  hangingPiece: 'Hängende Figur', trappedPiece: 'Gefangene Figur', capturingDefender: 'Beseitigung des Verteidigers',
  deflection: 'Ablenkung', attraction: 'Hinlenkung', intermezzo: 'Zwischenzug', xRayAttack: 'Röntgenangriff',
  clearance: 'Räumung', interference: 'Verstellung', mateIn1: 'Matt in 1', mateIn2: 'Matt in 2',
  backRankMate: 'Grundreihenmatt', smotheredMate: 'Ersticktes Matt',
};

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export function material(chess, color) {
  let s = 0;
  for (const row of chess.board()) for (const p of row) if (p) s += (p.color === color ? 1 : -1) * VAL[p.type];
  return s;
}
const uciMove = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const queens = (chess, color) => chess.findPiece({ type: 'q', color }).length;
const sideName = (c) => (c === 'w' ? 'Weiß' : 'Schwarz');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Lichess-Aufgabe -> line-Aufgabe (Ausgangsstellung vor dem Gegnerzug)
export function puzzleTask(p, extra = {}) {
  const c = new Chess(p.fen);
  const pre = c.move(uciMove(p.m[0]));
  return Object.assign({
    type: 'line', fen: c.fen(), pre: { fen: p.fen, from: pre.from, to: pre.to }, line: p.m.slice(1),
    prompt: `${sideName(c.turn())} am Zug. Finde den stärksten Zug.`,
    source: { id: p.id, rating: p.r, themes: p.t },
  }, extra);
}

function kingInCheck(chess) {
  return chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
}

// Führt eine Aufgabe auf einem Brett aus.
// mode: 'lesson' (mehrere Versuche, Hinweise), 'test' (ein Versuch), 'train' (wie lesson)
export class TaskRunner {
  constructor({ board, feedback, controls, getEngine, praise }) {
    this.board = board; this.feedbackEl = feedback; this.controlsEl = controls; this.getEngine = getEngine;
    this.praise = praise || ((firstTry) => (firstTry ? 'Richtig!' : 'Gelöst.'));
    this.timers = [];
  }

  say(cls, text) { if (this.feedbackEl) { this.feedbackEl.className = 'feedback ' + cls; this.feedbackEl.textContent = text; } }
  later(fn, ms) { const t = setTimeout(fn, ms); this.timers.push(t); }
  clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; }

  stop() {
    this.clearTimers();
    this.token = (this.token || 0) + 1;
    const b = this.board;
    b.opts.onSquareClick = null;
    b.opts.canPick = () => false;
    b.setInteractive(false);
    if (this.controlsEl) this.controlsEl.innerHTML = '';
  }

  run(task, { mode = 'lesson', onDone = () => {} } = {}) {
    this.stop();
    this.task = task; this.mode = mode; this.onDone = onDone;
    this.attempts = 0; this.hintNo = 0; this.finished = false; this.usedHint = false; this.moves = 0; this.busy = false;
    this.chess = new Chess(task.fen);
    this.color = this.chess.turn();
    this.startMaterial = material(this.chess, this.color);
    this.startQueens = { w: queens(this.chess, 'w'), b: queens(this.chess, 'b') };
    const b = this.board;
    b.setOrientation(task.orientation || this.color);
    b.setArrows([]);
    b.setHighlights({});
    b.opts.legalMoves = (sq) => this.chess.moves({ square: sq, verbose: true }).map((m) => ({ to: m.to, promotion: m.promotion }));
    b.opts.canPick = (sq, code) => !this.finished && !this.busy && code[0] === this.chess.turn() && this.chess.turn() === this.color;
    b.opts.onMove = (f, t, p) => this.onUserMove(f, t, p);
    b.opts.onSquareClick = null;
    this.say('', '');
    const token = this.token;
    if (task.pre) {
      // Gegnerzug zeigen, dann übergeben
      b.setPosition(task.pre.fen, { animate: false });
      b.setInteractive(false);
      this.later(() => {
        if (token !== this.token) return;
        b.setPosition(task.fen);
        b.setHighlights({ last: [task.pre.from, task.pre.to], check: kingInCheck(this.chess) });
        this.begin();
      }, 650);
    } else {
      b.setPosition(task.fen, { animate: false });
      b.setHighlights({ check: kingInCheck(this.chess) });
      this.begin();
    }
  }

  begin() {
    const t = this.task; const b = this.board;
    this.lineIdx = 0; this.found = new Set();
    if (t.type === 'mark') {
      b.setInteractive(true);
      b.opts.onSquareClick = (sq) => this.onMark(sq);
    } else if (t.type === 'choice') {
      b.setInteractive(false);
      b.setArrows(t.showArrows || []);
      this.renderChoices();
    } else {
      b.setInteractive(true);
    }
  }

  // ---------- Züge ----------
  isMate(uci) {
    const c = new Chess(this.chess.fen());
    try { c.move(uciMove(uci)); } catch (_) { return false; }
    return c.isCheckmate();
  }

  onUserMove(from, to, promotion) {
    const t = this.task;
    const uci = from + to + (promotion || '');
    if (t.type === 'move') return this.checkMove(uci, t.solutions);
    if (t.type === 'line') {
      const exp = t.line[this.lineIdx];
      const ok = uci === exp || (exp && exp.length === 5 && uci.slice(0, 4) === exp.slice(0, 4) && !promotion)
        || (this.isMate(exp) && this.isMate(uci));
      return this.checkLine(uci, ok);
    }
    if (t.type === 'play') return this.playMove(uci);
    if (t.type === 'engine') return this.engineMove(uci);
    return false;
  }

  // Aufgabe mit Engine-Prüfung (Wiederholung eigener Fehler): Jeder Zug zählt, der höchstens
  // eine Ungenauigkeit von der besten Fortsetzung entfernt ist (Bewertung wie in der Nachanalyse).
  engineMove(uci) {
    const t = this.task;
    if (uci === t.best || (t.best.length === 5 && uci.slice(0, 4) === t.best.slice(0, 4))) { this.apply(t.best.length === 5 ? t.best : uci); this.board.setHighlights({ last: [uci.slice(0, 2), uci.slice(2, 4)], good: uci.slice(2, 4) }); this.finish(true); return true; }
    const m = this.apply(uci);
    this.busy = true;
    this.say('hint', 'Die Engine prüft deinen Zug …');
    const token = this.token; const color = this.color;
    (async () => {
      const res = await this.getEngine().analyse(this.chess.fen(), { depth: 14, movetime: 1200 });
      if (token !== this.token) return;
      this.busy = false;
      const after = res ? whiteValue(res, this.chess.turn()) : null;
      const j = after === null ? 'fehler' : (this.chess.isCheckmate() ? null : judge(t.val, after, color));
      if (!j) { this.board.setHighlights({ last: [m.from, m.to], good: m.to }); this.finish(true); return; }
      this.chess = new Chess(t.fen);
      this.board.setPosition(t.fen);
      this.wrong(m.to, j === 'ungenau' ? 'Fast – der Zug ist noch ungenau. Es gibt Besseres.' : 'Nicht ganz – dieser Zug wäre wieder ein Fehler.');
    })();
    return true;
  }

  wrong(to, text) {
    this.attempts++;
    setTimeout(() => play('wrong'), 150);
    this.board.setHighlights({ bad: to, check: kingInCheck(this.chess) });
    this.later(() => this.board.setHighlights({ check: kingInCheck(this.chess) }), 700);
    if (this.mode === 'test') { this.finish(false, text || 'Leider nicht richtig.'); return false; }
    this.say('no', text || 'Nicht ganz – versuch es noch einmal.');
    return false;
  }

  apply(uci) {
    const m = this.chess.move(uciMove(uci));
    playMove(m);
    this.board.setPosition(this.chess.fen());
    this.board.setHighlights({ last: [m.from, m.to], check: kingInCheck(this.chess) });
    return m;
  }

  checkMove(uci, solutions) {
    const ok = solutions.includes(uci) || solutions.some((s) => s.length === 5 && s.slice(0, 4) === uci.slice(0, 4));
    if (!ok) return this.wrong(uci.slice(2, 4));
    const m = this.apply(ok && solutions.includes(uci) ? uci : solutions.find((s) => s.slice(0, 4) === uci.slice(0, 4)));
    this.board.setHighlights({ last: [m.from, m.to], good: m.to, check: kingInCheck(this.chess) });
    this.finish(true);
    return true;
  }

  checkLine(uci, ok) {
    if (!ok) return this.wrong(uci.slice(2, 4));
    const m = this.apply(uci);
    this.board.setHighlights({ last: [m.from, m.to], good: m.to, check: kingInCheck(this.chess) });
    this.lineIdx++;
    if (this.chess.isCheckmate() || this.lineIdx >= this.task.line.length) { this.finish(true); return true; }
    // Antwort des Gegners
    this.busy = true;
    const reply = this.task.line[this.lineIdx];
    const token = this.token;
    this.say('hint', 'Gut! Der Gegner antwortet …');
    this.later(() => {
      if (token !== this.token) return;
      this.apply(reply);
      this.lineIdx++;
      this.busy = false;
      this.say('hint', 'Richtig so weit. Wie geht es weiter?');
    }, 650);
    return true;
  }

  // ---------- Ausspielen gegen die Engine (F230) ----------
  async playMove(uci) {
    const t = this.task;
    this.apply(uci);
    this.moves = (this.moves || 0) + 1;
    if (this.checkGoal()) return true;
    if (this.chess.isGameOver()) {
      if (t.goal === 'hold' && this.chess.isDraw()) { this.finish(true); return true; }
      this.finish(false, this.chess.isStalemate() ? 'Patt – die Partie endet remis, das Ziel ist verfehlt.' : this.chess.isDraw() ? 'Die Partie endet remis – das Ziel ist verfehlt.' : 'Das Ziel ist verfehlt.'); return true;
    }
    this.busy = true;
    this.say('hint', 'Der Computer überlegt …');
    const token = this.token;
    const engine = this.getEngine();
    const t0 = performance.now();
    const reply = await engine.bestMove(this.chess.fen(), EXERCISE_LEVEL);
    const wait = EXERCISE_LEVEL.minTime - (performance.now() - t0);
    if (wait > 0) await sleep(wait);
    if (token !== this.token) return true;
    this.busy = false;
    if (reply) this.apply(reply);
    if (this.checkGoal()) return true;
    if (this.chess.isGameOver()) {
      if (t.goal === 'hold' && this.chess.isDraw()) { this.finish(true); return true; }
      this.finish(false, this.chess.isCheckmate() ? 'Du bist mattgesetzt worden.' : 'Die Partie endet remis – das Ziel ist verfehlt.'); return true;
    }
    if (t.goal === 'hold' && queens(this.chess, this.color === 'w' ? 'b' : 'w') > this.startQueens[this.color === 'w' ? 'b' : 'w']) { this.finish(false, 'Der Bauer ist durchgelaufen. Versuch es noch einmal.'); return true; }
    if (this.moves >= t.limit) {
      if (t.goal === 'hold') { this.finish(true); return true; }
      this.finish(false, `Das Ziel ist in ${t.limit} Zügen nicht erreicht. Versuch es noch einmal.`); return true;
    }
    const left = t.limit - this.moves;
    this.say('', t.goal === 'hold' ? `Du bist am Zug. Halte noch ${left} ${left === 1 ? 'Zug' : 'Züge'} durch.` : `Du bist am Zug. Noch ${left} ${left === 1 ? 'Zug' : 'Züge'}.`);
    return true;
  }

  checkGoal() {
    const t = this.task;
    if (t.goal === 'mate' && this.chess.isCheckmate() && this.chess.turn() !== this.color) { this.finish(true); return true; }
    if (t.goal === 'gain' && this.chess.turn() === this.color && material(this.chess, this.color) - this.startMaterial >= t.target) { this.finish(true); return true; }
    // Umwandlung gilt erst, wenn die neue Dame die Antwort des Gegners überstanden hat
    if (t.goal === 'promote' && this.chess.turn() === this.color && queens(this.chess, this.color) > this.startQueens[this.color]) { this.finish(true); return true; }
    return false;
  }

  // ---------- Markieren (F220) ----------
  onMark(sq) {
    if (this.finished) return;
    const t = this.task;
    if (t.targets.includes(sq)) {
      this.found.add(sq);
      this.board.setHighlights({ goods: [...this.found] });
      if (t.any || this.found.size === t.targets.length) this.finish(true);
      else this.say('hint', 'Richtig – es gibt noch mehr.');
    } else {
      this.attempts++;
      this.board.setHighlights({ goods: [...this.found], bads: [sq] });
      this.later(() => this.board.setHighlights({ goods: [...this.found] }), 700);
      if (this.mode === 'test') { this.finish(false, 'Leider nicht richtig.'); return; }
      this.say('no', 'Nicht ganz – sieh noch einmal genau hin.');
    }
  }

  // ---------- Auswahl (F240) ----------
  renderChoices() {
    const el = this.controlsEl; if (!el) return;
    el.innerHTML = '';
    this.task.options.forEach((opt, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn choice'; b.textContent = opt;
      b.onclick = () => this.onChoice(i, b);
      el.appendChild(b);
    });
  }
  onChoice(i, btn) {
    if (this.finished) return;
    const t = this.task;
    if (i === t.answer) { btn.classList.add('right'); this.finish(true); return; }
    btn.classList.add('wrong'); btn.disabled = true;
    this.attempts++;
    if (this.mode === 'test') { this.controlsEl.children[t.answer]?.classList.add('right'); this.finish(false, 'Leider nicht richtig.'); return; }
    this.say('no', 'Nicht ganz – versuch es noch einmal.');
  }

  // ---------- Abschluss, Hinweise, Lösung ----------
  finish(solved, text) {
    if (this.finished) return;
    this.finished = true; this.busy = false;
    if (solved) setTimeout(() => play('correct'), 180);
    const t = this.task;
    this.board.setInteractive(false);
    this.board.opts.onSquareClick = null;
    if (solved) {
      if (t.arrows) this.board.setArrows(t.arrows);
      const firstTry = this.attempts === 0 && !this.usedHint;
      const th = (t.source?.themes || []).filter((x) => THEME_DE[x]).map((x) => THEME_DE[x]);
      const body = [t.success, t.explain].filter(Boolean).join(' ') || (th.length ? 'Motiv: ' + th.join(', ') + '.' : t.type === 'play' ? 'Ziel erreicht.' : '');
      this.say('ok', this.praise(firstTry) + ' ' + body);
    } else {
      this.say('no', (text || 'Nicht gelöst.') + ' ' + (t.explain || this.solutionText()));
    }
    this.onDone({ solved, firstTry: solved && this.attempts === 0 && !this.usedHint, usedHint: !!this.usedHint });
  }

  solutionText() {
    const t = this.task;
    if (t.type === 'move') return 'Lösung: ' + this.sanOf(t.solutions[0], t.fen) + '.';
    if (t.type === 'engine') return 'Bester Zug: ' + this.sanOf(t.best, t.fen) + '.';
    if (t.type === 'line') return 'Lösung: ' + this.lineSan() + '.';
    if (t.type === 'mark') return 'Gesucht war: ' + t.targets.join(', ') + '.';
    return '';
  }
  sanOf(uci, fen = this.chess.fen()) {
    const c = new Chess(fen);
    try { return germanSan(c.move(uciMove(uci)).san); } catch (_) { return uci; }
  }
  lineSan() {
    const c = new Chess(this.task.fen); const out = [];
    for (const u of this.task.line) { try { out.push(germanSan(c.move(uciMove(u)).san)); } catch (_) { break; } }
    return out.join(' ');
  }

  hint() {
    if (this.finished || this.busy) return;
    const t = this.task;
    this.usedHint = true;
    const own = t.hints || [];
    if (this.hintNo < own.length) { this.say('hint', own[this.hintNo++]); return; }
    // Allgemeine Hinweise: erst die Figur, dann der Zug
    const next = t.type === 'move' ? t.solutions[0] : t.type === 'line' ? t.line[this.lineIdx] : t.type === 'engine' ? t.best : null;
    if (next) {
      const step = this.hintNo++ - own.length;
      if (step === 0) { this.board.setHighlights({ goods: [next.slice(0, 2)], check: kingInCheck(this.chess) }); this.say('hint', 'Diese Figur macht den entscheidenden Zug.'); }
      else { this.board.setArrows([[next.slice(0, 2), next.slice(2, 4)]]); this.say('hint', 'Der Pfeil zeigt den Zug.'); }
    } else if (t.type === 'play' && this.getEngine) {
      // Ausspielen: die Engine zeigt den besten Zug in der aktuellen Stellung
      const fen = this.chess.fen(); const token = this.token;
      this.say('hint', 'Die Engine sucht einen guten Zug …');
      this.getEngine().analyse(fen, { depth: 16, movetime: 1500 }).then((r) => {
        if (token !== this.token || this.finished || this.chess.fen() !== fen || !r?.pv?.length) return;
        const u = r.pv[0];
        this.board.setArrows([[u.slice(0, 2), u.slice(2, 4)]]);
        this.say('hint', 'Der Pfeil zeigt einen guten Zug.');
      }).catch(() => {});
    } else if (t.type === 'mark') {
      this.say('hint', 'Prüfe für jede Figur: Wird sie angegriffen? Wird sie gedeckt?');
    } else {
      this.say('hint', 'Lies die Frage noch einmal genau.');
    }
  }

  solve() {
    if (this.finished) return;
    const t = this.task;
    this.usedHint = true;
    if (t.type === 'move') { this.apply(t.solutions[0]); }
    else if (t.type === 'engine') { this.apply(t.best); }
    else if (t.type === 'line') { for (let i = this.lineIdx; i < t.line.length; i++) this.apply(t.line[i]); }
    else if (t.type === 'mark') { this.board.setHighlights({ goods: t.targets }); }
    else if (t.type === 'choice') { this.controlsEl.children[t.answer]?.classList.add('right'); }
    this.finish(false, 'Aufgelöst.');
  }
}
