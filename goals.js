// LensoSchach – maschinell prüfbare Aufträge für Themenpartien (F440)
// Ein Auftrag ist erfüllt, sobald seine Bedingung in einer Stellung der Partie gilt; „win“ und „hold“ erst am Ende.
import { Chess } from './lib/chess.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const material = (c, col) => { let s = 0; for (const row of c.board()) for (const p of row) if (p) s += (p.color === col ? 1 : -1) * VAL[p.type]; return s; };
const pieces = (c, col, types) => { const out = []; for (const row of c.board()) for (const p of row) if (p && p.color === col && types.includes(p.type)) out.push(p.square); return out; };
// Freibauern einer Farbe
function passed(c, col) {
  const own = pieces(c, col, 'p'); const opp = pieces(c, col === 'w' ? 'b' : 'w', 'p'); const F = 'abcdefgh';
  return own.filter((s) => !opp.some((o) => Math.abs(F.indexOf(o[0]) - F.indexOf(s[0])) <= 1 && (col === 'w' ? +o[1] > +s[1] : +o[1] < +s[1])));
}

// Prüft eine Stellung; turnAfterReply: der Nutzer ist am Zug (Material zählt erst nach der Antwort des Gegners)
function holds(g, c, col, start) {
  const rel = (r) => (col === 'w' ? r : 9 - r);
  switch (g.kind) {
    case 'file': return pieces(c, col, g.piece || 'r').some((s) => s[0] === g.file);
    case 'rank': return pieces(c, col, g.piece || 'r').some((s) => rel(+s[1]) === g.rank);
    case 'square': return pieces(c, col, g.piece || 'n').some((s) => g.squares.includes(s));
    case 'behind': {
      const P = passed(c, col);
      return pieces(c, col, 'r').some((r) => P.some((p) => p[0] === r[0] && (col === 'w' ? +r[1] < +p[1] : +r[1] > +p[1])));
    }
    case 'gain': return c.turn() === col && material(c, col) - start.mat >= g.target;
    case 'promote': return c.turn() === col && pieces(c, col, 'q').length > start.queens;
    case 'passed': return passed(c, col).some((s) => !g.files || g.files.includes(s[0])); // Freibauer, wahlweise auf bestimmten Linien
    default: return false;
  }
}

// goals: [{kind, text, …}]; game: {startFen, moves (SAN), color, outcome}
export function evalGoals(goals, game) {
  if (!goals || !goals.length) return [];
  const c = new Chess(game.startFen); const col = game.color;
  const start = { mat: material(c, col), queens: pieces(c, col, 'q').length };
  const done = goals.map(() => false);
  const look = () => goals.forEach((g, i) => { if (!done[i] && holds(g, c, col, start)) done[i] = true; });
  for (const san of game.moves || []) { try { c.move(san); } catch (_) { break; } look(); }
  return goals.map((g, i) => {
    if (g.kind === 'win') return { text: g.text, done: game.outcome === 'sieg', open: !game.outcome };
    if (g.kind === 'hold') return { text: g.text, done: !!game.outcome && game.outcome !== 'niederlage', open: !game.outcome };
    return { text: g.text, done: done[i], open: !done[i] && !game.outcome };
  });
}

export function goalsHtml(list, esc) {
  if (!list.length) return '';
  return `<ul class="goal-list">${list.map((g) => `<li class="${g.done ? 'ok' : g.open ? 'open' : 'no'}"><span aria-hidden="true">${g.done ? '✓' : g.open ? '○' : '✗'}</span> ${esc(g.text)}${g.done ? '<span class="sr-only"> – erfüllt</span>' : g.open ? '<span class="sr-only"> – offen</span>' : '<span class="sr-only"> – nicht erfüllt</span>'}</li>`).join('')}</ul>`;
}
