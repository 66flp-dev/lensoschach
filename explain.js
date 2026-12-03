// LensoSchach – Erklärungen zu Zügen (Trainer und Nachanalyse)
// Regelbasiert aus Stellung, Zug und Engine-Varianten: Was ist am gespielten Zug schlecht,
// was antwortet der Gegner, wozu dient der bessere Zug? Keine Aussage ohne Grundlage im Brett.

import { Chess } from './lib/chess.js';
import { germanSan } from './board.js';
import { winPct, lineText } from './analysis.js';
import { material } from './tasks.js';
import { structuralChanges } from './features.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };
const ACC = { p: 'den Bauern', n: 'den Springer', b: 'den Läufer', r: 'den Turm', q: 'die Dame', k: 'den König' };
const NOM = { p: 'der Bauer', n: 'der Springer', b: 'der Läufer', r: 'der Turm', q: 'die Dame', k: 'der König' };
const PRON = { p: 'ihn', n: 'ihn', b: 'ihn', r: 'ihn', q: 'sie', k: 'ihn' };
const other = (c) => (c === 'w' ? 'b' : 'w');
const uciMove = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
export const joinDe = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' und ' + a[a.length - 1]);

function own(c, color) { const out = []; for (const row of c.board()) for (const p of row) if (p && p.color === color) out.push(p); return out; }
// Figur auf sq ist bedroht: angegriffen und ungedeckt oder von einer geringeren Figur angegriffen
function threat(c, sq) {
  const p = c.get(sq); if (!p || p.type === 'k') return null;
  const att = c.attackers(sq, other(p.color)); if (!att.length) return null;
  const low = att.map((s) => ({ s, t: c.get(s).type })).sort((a, b) => VAL[a.t] - VAL[b.t])[0];
  const defended = c.attackers(sq, p.color).length > 0;
  if (!defended || VAL[low.t] < VAL[p.type]) return { by: low.t, at: low.s, defended };
  return null;
}

// Merkmale eines Zuges: was er bewirkt (pos) und was er preisgibt (neg); Sätze in der dritten Person
export function moveFeatures(fen, uci) {
  const before = new Chess(fen); const c = new Chess(fen);
  const color = c.turn(); const opp = other(color);
  let m; try { m = c.move(uciMove(uci)); } catch (_) { return null; }
  const pos = []; const neg = [];
  const moveNo = Number(fen.split(' ')[5]) || 1;
  if (c.isCheckmate()) pos.push('setzt matt');
  else if (m.captured) pos.push(`schlägt ${ACC[m.captured]} auf ${m.to}${c.inCheck() ? ' mit Schach' : ''}`);
  else if (c.inCheck()) pos.push('gibt Schach');
  if (/[kq]/.test(m.flags)) pos.push('bringt den König mit der Rochade in Sicherheit');
  if (m.promotion) pos.push(`wandelt den Bauern in ${m.promotion === 'q' ? 'eine Dame' : 'eine Figur'} um`);
  // aus der Gefahr gebracht
  if (!m.captured && threat(before, m.from) && !threat(c, m.to)) pos.push(`bringt ${ACC[m.piece]} aus der Gefahr`);
  // neue Angriffe der gezogenen Figur
  const hits = own(c, opp).filter((t) => t.type !== 'k' && c.attackers(t.square, color).includes(m.to)
    && !before.attackers(t.square, color).includes(m.from)
    && (VAL[t.type] > VAL[m.piece] || !c.attackers(t.square, opp).length) && (t.type !== 'p' || !c.attackers(t.square, opp).length));
  if (hits.length) pos.push(`greift ${joinDe(hits.slice(0, 2).map((t) => `${ACC[t.type]} auf ${t.square}`))} an`);
  // deckt eine bedrohte eigene Figur
  const saved = own(c, color).filter((q) => q.square !== m.to && threat(before, q.square) && !threat(c, q.square) && c.attackers(q.square, color).includes(m.to));
  if (saved.length) pos.push(`deckt ${ACC[saved[0].type]} auf ${saved[0].square}`);
  // Entwicklung und Zentrum (Eröffnung)
  if (/[nb]/.test(m.piece) && m.from[1] === (color === 'w' ? '1' : '8') && moveNo <= 15) pos.push(`entwickelt ${ACC[m.piece]}`);
  if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(m.to) && moveNo <= 15) pos.push('besetzt das Zentrum');
  // Turm auf offene Linie
  if (m.piece === 'r' && m.from[0] !== m.to[0]) {
    const pawns = (col) => own(c, col).some((p) => p.type === 'p' && p.square[0] === m.to[0]);
    if (!pawns(color)) pos.push(`stellt den Turm auf die ${pawns(opp) ? 'halboffene' : 'offene'} ${m.to[0]}-Linie`);
  }
  // Freibauer vorgeschoben
  if (m.piece === 'p') {
    const f = m.to.charCodeAt(0); const r = Number(m.to[1]);
    const blockers = own(c, opp).filter((p) => p.type === 'p' && Math.abs(p.square.charCodeAt(0) - f) <= 1 && (color === 'w' ? Number(p.square[1]) > r : Number(p.square[1]) < r));
    if (!blockers.length && (color === 'w' ? r >= 4 : r <= 5)) pos.push('schiebt den Freibauern vor');
  }

  // Schwächen des Zuges
  const t = threat(c, m.to);
  if (t && !c.isCheckmate() && !(m.captured && VAL[m.captured] >= VAL[m.piece])) {
    neg.push(t.defended
      ? `stellt ${ACC[m.piece]} auf ${m.to}, wo ${PRON[m.piece]} ${NOM[t.by]} auf ${t.at} schlagen kann`
      : `stellt ${ACC[m.piece]} ungedeckt auf ${m.to} – ${NOM[t.by]} auf ${t.at} kann ${PRON[m.piece]} schlagen`);
  }
  for (const q of own(c, color)) {
    if (q.square === m.to || VAL[q.type] < 3 && q.type !== 'p') continue;
    const was = threat(before, q.square); const now = threat(c, q.square);
    if (!now || neg.length >= 2) continue;
    if (!was && before.attackers(q.square, color).includes(m.from)) neg.push(`gibt die Deckung ${q.type === 'q' ? 'der Dame' : 'des ' + { p: 'Bauern', n: 'Springers', b: 'Läufers', r: 'Turms', k: 'Königs' }[q.type]} auf ${q.square} auf`);
    else if (was && VAL[q.type] >= 3 && !(m.captured && VAL[m.captured] >= VAL[q.type])) neg.push(`lässt ${ACC[q.type]} auf ${q.square} hängen`);
  }
  // Königssicherheit
  const king = c.findPiece({ type: 'k', color })[0];
  if (m.piece === 'p' && king) {
    const kf = king.charCodeAt(0); const home = color === 'w' ? '1' : '8';
    if (king[1] === home && Math.abs(m.from.charCodeAt(0) - kf) <= 1 && (kf >= 'f'.charCodeAt(0) || kf <= 'c'.charCodeAt(0))) neg.push('lockert die Bauern vor deinem König');
  }
  const rb = before.getCastlingRights(color); const ra = c.getCastlingRights(color);
  if ((rb.k || rb.q) && !(ra.k || ra.q) && !/[kq]/.test(m.flags)) neg.push('kostet das Rochaderecht');
  // Bauernstruktur und Läuferpaar (F420)
  const sc = structuralChanges(fen, c.fen(), color);
  pos.push(...sc.pos); neg.push(...sc.neg);
  return { san: germanSan(m.san), pos, neg, move: m, after: c };
}

const lossWords = (d) => (d >= 8 ? 'die Dame' : d >= 5 ? 'einen Turm' : d >= 3 ? 'eine Figur' : d >= 2 ? 'zwei Bauerneinheiten' : 'einen Bauern');
function materialAfter(fen, pv, color) {
  const c = new Chess(fen); const start = material(c, color); let res = { lost: 0, plies: 0 }; let n = 0;
  for (const u of pv.slice(0, 6)) {
    try { c.move(uciMove(u)); } catch (_) { break; }
    n++;
    if (n % 2 === 0 || n === pv.length) res = { lost: Math.max(0, start - material(c, color)), plies: n };
  }
  return res;
}

// Erklärung eines schwächeren Zuges. Liefert Sätze (Klartext, ohne HTML).
// prevFen: Stellung vor dem Zug; played/best: UCI; afterPv: beste Fortsetzung des Gegners danach;
// beforeV/afterV: Bewertungen (Sicht Weiß); color: Seite, die gezogen hat; who: 'du' oder 'computer'
export function explainMove({ prevFen, played, best, afterPv = [], beforeV, afterV, color, who = 'du' }) {
  const out = [];
  const f = moveFeatures(prevFen, played);
  if (!f) return out;
  const du = who === 'du';
  if (f.neg.length) out.push(`${du ? 'Dein' : 'Sein'} Zug ${f.san} ${joinDe(f.neg.slice(0, 3))}.`);
  const fen = f.after.fen();
  if (afterPv.length) {
    const r = moveFeatures(fen, afterPv[0]);
    const ml = materialAfter(fen, afterPv, color);
    const what = r && r.pos.length ? ` – der Zug ${joinDe(r.pos.slice(0, 2))}` : '';
    let s = `Darauf ${du ? 'spielt der Gegner' : 'konntest du'} am besten ${lineText(fen, [afterPv[0]], 1)}${what}.`;
    if (ml.lost >= 1 && ml.plies >= 2) s += ` Nach ${lineText(fen, afterPv, ml.plies)} ${du ? 'verlierst du' : 'verliert der Computer'} ${lossWords(ml.lost)}.`;
    out.push(s);
  }
  if (best && best !== played) {
    const b = moveFeatures(prevFen, best);
    if (b) out.push(`Besser war ${lineText(prevFen, [best], 1)}${b.pos.length ? `: Der Zug ${joinDe(b.pos.slice(0, 3))}` : ''}.`);
  }
  if (beforeV !== undefined && afterV !== undefined) {
    const pov = (v) => (color === 'w' ? v : -v);
    const a = Math.round(winPct(pov(beforeV))); const z = Math.round(winPct(pov(afterV)));
    if (z < a) out.push(`${du ? 'Deine' : 'Seine'} Gewinnaussichten laut Engine sinken damit von ${a} % auf ${z} %.`);
  }
  if (out.length <= 1 && !f.neg.length) out.unshift('Der Unterschied ist eher stellungsbedingt als taktisch.');
  return out;
}
