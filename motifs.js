// LensoSchach – Erkennung taktischer Motive (F410), regelbasiert
// Eingabe: Stellung und Hauptvariante der Engine (bester oder verpasster Zug zuerst).
// Die Regeln lehnen sich an die Themen-Erkennung des Lichess-Aufgabengenerators an
// (lichess-puzzler, cook.py); dort nicht sicher erkennbare Motive bleiben unbenannt.

import { Chess } from './lib/chess.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };
const NAME = { p: 'Bauer', n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König' };
const ACC = { p: 'den Bauern', n: 'den Springer', b: 'den Läufer', r: 'den Turm', q: 'die Dame', k: 'den König' };
const NOM = { p: 'der Bauer', n: 'der Springer', b: 'der Läufer', r: 'der Turm', q: 'die Dame', k: 'der König' };
const DAT = { p: 'den Bauern', n: 'den Springer', b: 'den Läufer', r: 'den Turm', q: 'die Dame', k: 'den König' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export const MOTIFS = {
  matt: { label: 'Matt', lesson: null },
  grundreihe: { label: 'Grundreihenmatt', lesson: 'b-grundreihe' },
  erstickt: { label: 'Ersticktes Matt', lesson: null },
  gabel: { label: 'Gabel', lesson: 'a-gabel' },
  doppelschach: { label: 'Doppelschach', lesson: null },
  abzug: { label: 'Abzugsangriff', lesson: null },
  spiess: { label: 'Spieß', lesson: null },
  fesselung: { label: 'Fesselung', lesson: null },
  haengend: { label: 'Hängende Figur', lesson: 'a-kontrollblick' },
};

// ---------- Hilfen ----------
const FILES = 'abcdefgh';
const xy = (sq) => [FILES.indexOf(sq[0]), Number(sq[1]) - 1];
const sqOf = (x, y) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? FILES[x] + (y + 1) : null);
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const dirsOf = (t) => (t === 'r' ? ORTHO : t === 'b' ? DIAG : t === 'q' ? ORTHO.concat(DIAG) : []);
const uci = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const other = (c) => (c === 'w' ? 'b' : 'w');

function pieces(c, color) {
  const out = [];
  for (const row of c.board()) for (const p of row) if (p && p.color === color) out.push(p);
  return out;
}
const defenders = (c, sq, color) => c.attackers(sq, color);
// Figur auf sq (Farbe color) ist ungedeckt
const hanging = (c, sq, color) => defenders(c, sq, color).length === 0;
// Figur steht schlecht: angegriffen und ungedeckt oder von einer geringeren Figur angegriffen
function badSpot(c, sq) {
  const p = c.get(sq); if (!p) return false;
  const att = c.attackers(sq, other(p.color));
  if (!att.length) return false;
  if (hanging(c, sq, p.color)) return true;
  return att.some((a) => VAL[c.get(a).type] < VAL[p.type]);
}
// Gegnerische Figuren, die die Figur auf from angreift
function targets(c, from) {
  const me = c.get(from); if (!me) return [];
  return pieces(c, other(me.color)).filter((p) => c.attackers(p.square, me.color).includes(from));
}
// Erste Figur auf einem Strahl ab sq (ohne sq selbst)
function firstOnRay(c, sq, [dx, dy]) {
  let [x, y] = xy(sq);
  for (;;) {
    x += dx; y += dy;
    const s = sqOf(x, y); if (!s) return null;
    const p = c.get(s); if (p) return { ...p, square: s };
  }
}
function applyLine(fen, line, n) {
  const c = new Chess(fen); const moves = [];
  for (const u of line.slice(0, n)) { try { moves.push(c.move(uci(u))); } catch (_) { break; } }
  return { c, moves };
}

// ---------- Einzelmotive ----------
function detectMate(fen, line, color) {
  const { c, moves } = applyLine(fen, line, line.length);
  if (!c.isCheckmate() || c.turn() === color) return null;
  const n = Math.ceil(moves.length / 2);
  const king = c.findPiece({ type: 'k', color: c.turn() })[0];
  const [kx, ky] = xy(king);
  const backRank = c.turn() === 'w' ? 0 : 7;
  const fwd = c.turn() === 'w' ? 1 : -1;
  const last = moves[moves.length - 1];
  // Grundreihenmatt (wie Lichess): König auf der Grundreihe, Felder davor mit eigenen, ungedeckten Figuren verstellt, Schach von der Grundreihe
  if (ky === backRank) {
    const front = [sqOf(kx, ky + fwd), sqOf(kx - 1, ky + fwd), sqOf(kx + 1, ky + fwd)].filter(Boolean);
    const blocked = front.every((s) => { const p = c.get(s); return p && p.color === c.turn() && !c.attackers(s, color).length; });
    const checkers = c.attackers(king, color);
    if (blocked && checkers.some((s) => xy(s)[1] === backRank)) return { id: 'grundreihe', n, text: `Matt in ${n}: Der König ist auf der Grundreihe von eigenen Figuren eingesperrt.`, squares: [king] };
  }
  // Ersticktes Matt: Springer setzt matt, alle Nachbarfelder des Königs mit eigenen Figuren besetzt
  if (last.piece === 'n') {
    let smothered = true;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const s = sqOf(kx + dx, ky + dy); if (!s) continue;
      const p = c.get(s); if (!p || p.color !== c.turn()) smothered = false;
    }
    if (smothered) return { id: 'erstickt', n, text: `Matt in ${n}: Der Springer setzt den von eigenen Figuren umstellten König matt.`, squares: [king, last.to] };
  }
  return { id: 'matt', n, text: `Matt in ${n} ${n === 1 ? 'Zug' : 'Zügen'}.`, squares: [king] };
}

function detectFork(fen, line, color) {
  // Eigene Züge der Variante, ohne den letzten Zug der Variante (wie Lichess)
  for (let i = 0; i < Math.min(line.length - 1, 5); i += 2) {
    const { c, moves } = applyLine(fen, line, i + 1);
    const m = moves[i]; if (!m || m.color !== color || m.piece === 'k') continue;
    if (badSpot(c, m.to)) continue;
    const hits = targets(c, m.to).filter((t) => t.type !== 'p'
      && (VAL[t.type] > VAL[m.piece] || (hanging(c, t.square, t.color) && !c.attackers(m.to, other(color)).includes(t.square))));
    if (hits.length >= 2) {
      const names = hits.sort((a, b) => VAL[b.type] - VAL[a.type]).map((t) => ACC[t.type]);
      const list = names.length === 2 ? names.join(' und ') : names.slice(0, -1).join(', ') + ' und ' + names[names.length - 1];
      return { id: 'gabel', ply: i, text: `Gabel: ${cap(NOM[m.piece])} auf ${m.to} greift ${list} zugleich an.`, squares: [m.to, ...hits.map((t) => t.square)] };
    }
  }
  return null;
}

function detectDiscovered(fen, line, color) {
  for (let i = 0; i < Math.min(line.length, 5); i += 2) {
    const before = applyLine(fen, line, i).c;
    const { c, moves } = applyLine(fen, line, i + 1);
    const m = moves[i]; if (!m || m.color !== color) continue;
    const checkers = c.inCheck() ? c.attackers(c.findPiece({ type: 'k', color: other(color) })[0], color) : [];
    if (checkers.length >= 2) return { id: 'doppelschach', ply: i, text: 'Doppelschach: Zwei Figuren geben zugleich Schach – nur ein Königszug hilft.', squares: checkers };
    // Linienfiguren, deren Linie durch das Ausgangsfeld des Zuges führt
    for (const s of pieces(c, color)) {
      if (s.square === m.to || !dirsOf(s.type).length) continue;
      for (const d of dirsOf(s.type)) {
        // liegt m.from auf diesem Strahl?
        let [x, y] = xy(s.square); let passes = false;
        for (;;) { x += d[0]; y += d[1]; const q = sqOf(x, y); if (!q) break; if (q === m.from) { passes = true; break; } if (before.get(q) && q !== m.from) break; }
        if (!passes) continue;
        const t = firstOnRay(c, s.square, d);
        if (!t || t.color === color) continue;
        if (before.attackers(t.square, color).includes(s.square)) continue; // griff schon vorher an
        const strong = t.type === 'k' || VAL[t.type] > VAL[s.type] || hanging(c, t.square, t.color);
        if (!strong) continue;
        if (t.type === 'k') return { id: 'abzug', ply: i, text: `Abzugsschach: Der Zug gibt die Linie für ${DAT[s.type]} frei, der nun Schach bietet.`, squares: [s.square, t.square, m.to] };
        // bestätigt, wenn die Variante die Figur später schlägt
        const later = applyLine(fen, line, Math.min(line.length, i + 5)).moves.slice(i + 1).some((x) => x.color === color && x.to === t.square && x.captured);
        if (later) return { id: 'abzug', ply: i, text: `Abzugsangriff: Der Zug gibt die Linie für ${DAT[s.type]} frei, der nun ${ACC[t.type]} auf ${t.square} angreift.`, squares: [s.square, t.square, m.to] };
      }
    }
  }
  // Lichess-Regel: ein späteres Schlagen entlang einer Linie, die der vorige eigene Zug geöffnet hat
  const { moves: all } = applyLine(fen, line, Math.min(line.length, 7));
  for (let i = 2; i < all.length; i += 2) {
    const m = all[i]; const prev = all[i - 2]; const opp = all[i - 1];
    if (!m || m.color !== color || !m.captured || !prev) continue;
    if (opp && opp.to === m.to) continue;
    if (between(m.from, m.to).includes(prev.from) && m.to !== prev.to && m.from !== prev.to && !/[kq]/.test(prev.flags.replace(/[^kq]/g, ''))) {
      return { id: 'abzug', ply: i - 2, text: `Abzugsangriff: Der Zug ${prev.san} öffnet die Linie, auf der danach ${NOM[m.piece]} ${ACC[m.captured]} auf ${m.to} schlägt.`, squares: [prev.from, m.from, m.to] };
    }
  }
  return null;
}

// Felder strikt zwischen a und b auf einer Linie
function between(a, b) {
  const [x1, y1] = xy(a); const [x2, y2] = xy(b);
  const dx = Math.sign(x2 - x1); const dy = Math.sign(y2 - y1);
  if (!(x1 === x2 || y1 === y2 || Math.abs(x2 - x1) === Math.abs(y2 - y1))) return [];
  const out = []; let x = x1 + dx; let y = y1 + dy;
  while (x !== x2 || y !== y2) { out.push(sqOf(x, y)); x += dx; y += dy; }
  return out;
}

function detectSkewer(fen, line, color) {
  for (let i = 0; i < Math.min(line.length - 2, 5); i += 2) {
    const { c, moves } = applyLine(fen, line, i + 1);
    const m = moves[i]; if (!m || m.color !== color || !dirsOf(m.piece).length) continue;
    for (const d of dirsOf(m.piece)) {
      const y1 = firstOnRay(c, m.to, d);
      if (!y1 || y1.color === color || VAL[y1.type] < 5) continue;
      // hinter der angegriffenen Figur
      let [x, y] = xy(y1.square); let z = null;
      for (;;) { x += d[0]; y += d[1]; const q = sqOf(x, y); if (!q) break; const p = c.get(q); if (p) { z = { ...p, square: q }; break; } }
      if (!z || z.color === color || VAL[z.type] >= VAL[y1.type] || z.type === 'p') continue;
      const later = applyLine(fen, line, Math.min(line.length, i + 4)).moves.slice(i + 1).some((x2) => x2.color === color && x2.to === z.square && x2.captured);
      if (later) return { id: 'spiess', ply: i, text: `Spieß: ${cap(NOM[m.piece])} greift ${ACC[y1.type]} an; weicht ${y1.type === 'q' ? 'sie' : 'er'} aus, fällt ${NOM[z.type]} dahinter.`, squares: [m.to, y1.square, z.square] };
    }
  }
  return null;
}

// Fesselungen: eigene Linienfigur – gegnerische Figur – wertvollere gegnerische Figur (oder König)
function pinsOf(c, color) {
  const out = [];
  for (const s of pieces(c, color)) {
    for (const d of dirsOf(s.type)) {
      const a = firstOnRay(c, s.square, d);
      if (!a || a.color === color || a.type === 'k') continue;
      const b = firstOnRay(c, a.square, d);
      if (!b || b.color === color) continue;
      if (b.type === 'k' || VAL[b.type] > VAL[a.type]) out.push({ pinner: s.square, pinned: a.square, behind: b.square, pt: a.type, bt: b.type, absolute: b.type === 'k' });
    }
  }
  return out;
}
// Absolute Fesselungen der Farbe col (an den eigenen König): gefesselte Figur und Linie bis zur fesselnden Figur
function absolutePins(c, col) {
  const k = c.findPiece({ type: 'k', color: col })[0]; if (!k) return [];
  const out = [];
  for (const d of ORTHO.concat(DIAG)) {
    const a = firstOnRay(c, k, d);
    if (!a || a.color !== col) continue;
    const b = firstOnRay(c, a.square, d);
    if (!b || b.color === col) continue;
    const ok = ORTHO.some((o) => o[0] === d[0] && o[1] === d[1]) ? /[rq]/.test(b.type) : /[bq]/.test(b.type);
    if (!ok) continue;
    out.push({ pinned: a.square, pt: a.type, pinner: b.square, line: [...between(k, b.square), b.square] });
  }
  return out;
}
function detectPinLichess(fen, line, color) {
  for (let i = 0; i < Math.min(line.length, 5); i += 2) {
    const { c, moves } = applyLine(fen, line, i + 1);
    if (!moves[i] || moves[i].color !== color) continue;
    for (const p of absolutePins(c, other(color))) {
      // verhindert Angriff: die gefesselte Figur griffe sonst eine wertvollere oder ungedeckte eigene Figur an
      const blocked = pieces(c, color).filter((t) => !p.line.includes(t.square) && c.attackers(t.square, other(color)).includes(p.pinned)
        && (VAL[t.type] > VAL[p.pt] || hanging(c, t.square, color)));
      // verhindert Flucht: angegriffen von einer geringeren Figur auf der Fesselungslinie
      const escape = c.attackers(p.pinned, color).some((a) => p.line.includes(a) && VAL[p.pt] > VAL[c.get(a).type]);
      if (blocked.length || escape) {
        return { id: 'fesselung', ply: i, text: `Fesselung: ${cap(NOM[p.pt])} auf ${p.pinned} ist an den König gefesselt und darf nicht ziehen.`, squares: [p.pinner, p.pinned] };
      }
    }
  }
  return null;
}

function detectPin(fen, line, color) {
  const lp = detectPinLichess(fen, line, color);
  if (lp) return lp;
  for (let i = 0; i < Math.min(line.length, 3); i += 2) {
    const before = applyLine(fen, line, i).c;
    const { c, moves } = applyLine(fen, line, i + 1);
    const m = moves[i]; if (!m || m.color !== color) continue;
    const old = new Set(pinsOf(before, color).map((p) => p.pinned));
    const later = applyLine(fen, line, Math.min(line.length, i + 6)).moves.slice(i + 1);
    for (const p of pinsOf(c, color)) {
      const created = p.pinner === m.to && !old.has(p.pinned);
      const attacksPinned = c.attackers(p.pinned, color).includes(m.to) && m.to !== p.pinner;
      if (!created && !attacksPinned) continue;
      if (VAL[p.pt] < 3 && !p.absolute) continue;
      const won = later.some((x) => x.color === color && x.captured && (x.to === p.pinned || x.to === p.behind));
      if (won) return { id: 'fesselung', ply: i, text: `Fesselung: ${cap(NOM[p.pt])} auf ${p.pinned} ist an ${ACC[p.bt]} gefesselt${p.absolute ? ' und darf nicht ziehen' : ''}.`, squares: [p.pinner, p.pinned, p.behind] };
    }
  }
  return null;
}

function detectHanging(fen, line, color) {
  const c = new Chess(fen);
  const m0 = line[0] ? (() => { try { return new Chess(fen).move(uci(line[0])); } catch (_) { return null; } })() : null;
  if (!m0 || m0.color !== color || !m0.captured || m0.captured === 'p') return null;
  if (!hanging(c, m0.to, other(color))) return null;
  return { id: 'haengend', ply: 0, text: `Hängende Figur: ${cap(NOM[m0.captured])} auf ${m0.to} war ungedeckt.`, squares: [m0.to] };
}

// ---------- Gesamterkennung ----------
// fen: Stellung vor dem Zug; line: Hauptvariante (UCI), erster Zug von der Seite am Zug.
// Liefert die erkannten Motive, wichtigstes zuerst.
export function detectMotifs(fen, line) {
  if (!line?.length) return [];
  const color = fen.split(' ')[1];
  const found = [];
  const mate = detectMate(fen, line, color);
  if (mate) found.push(mate);
  for (const f of [detectFork, detectDiscovered, detectSkewer, detectPin, detectHanging]) {
    try { const r = f(fen, line, color); if (r) found.push(r); } catch (e) { /* Motiv nicht bestimmbar */ }
  }
  return found.map((r) => ({ ...r, label: MOTIFS[r.id].label, lesson: MOTIFS[r.id].lesson }));
}

export { NAME as PIECE_NAMES };
