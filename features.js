// LensoSchach – Stellungsmerkmale (F420)
// Regelbasiert aus Bauernstruktur und Figurenstellung. Die Merkmale beschreiben die Stellung,
// sie bewerten sie nicht: Ob ein Isolani schwach oder ein Läuferpaar stark ist, hängt von der
// Stellung ab. Die Bewertung bleibt bei der Engine.

import { Chess } from './lib/chess.js';

const FILES = 'abcdefgh';
const other = (c) => (c === 'w' ? 'b' : 'w');
const SIDE = { w: 'Weiß', b: 'Schwarz' };
const fileIdx = (sq) => FILES.indexOf(sq[0]);
const rank = (sq) => Number(sq[1]);
const sqColor = (sq) => (fileIdx(sq) + rank(sq)) % 2; // 1 = dunkel (a1), 0 = hell (h1); nur für Vergleiche benutzt

function pieces(c) {
  const out = [];
  for (const row of c.board()) for (const p of row) if (p) out.push(p);
  return out;
}

// Liefert { w: [...], b: [...], open: [...] }; jedes Merkmal: { id, key, side, kind: 'plus'|'minus'|'info', label, text, squares }
export function positionFeatures(fen) {
  let c; try { c = new Chess(fen); } catch (_) { return { w: [], b: [], open: [] }; }
  const all = pieces(c);
  const by = (color, type) => all.filter((p) => p.color === color && p.type === type).map((p) => p.square);
  const pawns = { w: by('w', 'p'), b: by('b', 'p') };
  const moveNo = Number(fen.split(' ')[5]) || 1;
  const heavy = all.filter((p) => /[qr]/.test(p.type)).length;
  const out = { w: [], b: [], open: [] };
  const add = (side, f) => out[side].push({ side, ...f });

  for (const side of ['w', 'b']) {
    const opp = other(side);
    const mine = pawns[side];
    const onFile = (f, list = mine) => list.filter((s) => fileIdx(s) === f);
    // Doppelbauern
    for (let f = 0; f < 8; f++) {
      const sqs = onFile(f);
      if (sqs.length >= 2) add(side, { id: 'doppelbauer', key: `doppel-${FILES[f]}`, kind: 'minus', label: sqs.length > 2 ? 'Tripelbauer' : 'Doppelbauer', text: `${sqs.length > 2 ? 'Tripelbauer' : 'Doppelbauer'} auf der ${FILES[f]}-Linie (${sqs.join(', ')})`, squares: sqs });
    }
    // Isolierte Bauern (je Linie einmal)
    for (let f = 0; f < 8; f++) {
      const sqs = onFile(f);
      if (!sqs.length) continue;
      const neighbours = (f > 0 ? onFile(f - 1).length : 0) + (f < 7 ? onFile(f + 1).length : 0);
      if (neighbours) continue;
      const dame = f === 3 && sqs.length === 1;
      add(side, { id: 'isolani', key: `iso-${FILES[f]}`, kind: 'minus', label: dame ? 'Isolani' : 'isolierter Bauer', text: dame ? `isolierter Damenbauer (Isolani) auf ${sqs[0]}` : `isolierter Bauer auf ${sqs.join(', ')}`, squares: sqs });
    }
    // Freibauern
    for (const s of mine) {
      const f = fileIdx(s); const r = rank(s);
      const ahead = pawns[opp].some((o) => Math.abs(fileIdx(o) - f) <= 1 && (side === 'w' ? rank(o) > r : rank(o) < r));
      const blockedByOwn = mine.some((o) => fileIdx(o) === f && (side === 'w' ? rank(o) > r : rank(o) < r));
      if (ahead || blockedByOwn) continue;
      const guarded = mine.some((o) => Math.abs(fileIdx(o) - f) === 1 && rank(o) === r + (side === 'w' ? -1 : 1));
      const adv = side === 'w' ? r : 9 - r;
      add(side, { id: 'freibauer', key: `frei-${s}`, kind: 'plus', label: guarded ? 'gedeckter Freibauer' : 'Freibauer', text: `${guarded ? 'gedeckter Freibauer' : 'Freibauer'} auf ${s}${adv >= 6 ? ' – schon weit vorgerückt' : ''}`, squares: [s], adv });
    }
    // Läuferpaar
    const bishops = by(side, 'b');
    if (bishops.length >= 2 && new Set(bishops.map(sqColor)).size === 2 && by(opp, 'b').length < 2) {
      add(side, { id: 'laeuferpaar', key: 'lp', kind: 'plus', label: 'Läuferpaar', text: 'Läuferpaar (der Gegner hat es nicht mehr)', squares: bishops });
    }
    // Entwicklungsrückstand (Eröffnung)
    const home = side === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'];
    const ohome = side === 'w' ? ['b8', 'g8', 'c8', 'f8'] : ['b1', 'g1', 'c1', 'f1'];
    const und = home.filter((s) => { const p = c.get(s); return p && p.color === side && /[nb]/.test(p.type); });
    const oUnd = ohome.filter((s) => { const p = c.get(s); return p && p.color === opp && /[nb]/.test(p.type); });
    if (moveNo <= 20 && moveNo >= 6 && (und.length - oUnd.length >= 2 || (und.length >= 3 && moveNo >= 10))) {
      add(side, { id: 'entwicklung', key: 'entw', kind: 'minus', label: 'Entwicklungsrückstand', text: `Entwicklungsrückstand: ${und.length} ${und.length === 1 ? 'Leichtfigur steht' : 'Leichtfiguren stehen'} noch auf der Grundreihe (${SIDE[opp]}: ${oUnd.length})`, squares: und });
    }
    // König in der Mitte
    const k = by(side, 'k')[0];
    const baseRank = side === 'w' ? [1, 2] : [8, 7];
    if (k && moveNo >= 10 && by(opp, 'q').length && baseRank.includes(rank(k)) && 'def'.includes(k[0])) {
      const rights = c.getCastlingRights(side);
      const centreOpen = [3, 4].some((f) => !onFile(f).length && !onFile(f, pawns[opp]).length);
      add(side, { id: 'koenig', key: 'kmitte', kind: 'minus', label: 'König in der Mitte', text: `König noch in der Mitte (${k})${rights.k || rights.q ? ', Rochade noch möglich' : ', Rochaderecht verloren'}${centreOpen ? ' – und die Mitte ist schon geöffnet' : ''}`, squares: [k] });
    }
  }
  // Offene Linien (nur solange Türme oder Damen auf dem Brett sind)
  if (heavy) {
    for (let f = 0; f < 8; f++) {
      const w = pawns.w.some((s) => fileIdx(s) === f); const b = pawns.b.some((s) => fileIdx(s) === f);
      if (w && b) continue;
      const rooks = all.filter((p) => /[rq]/.test(p.type) && fileIdx(p.square) === f);
      if (!w && !b) {
        out.open.push({ side: null, id: 'offen', key: `offen-${FILES[f]}`, kind: 'info', label: `offene ${FILES[f]}-Linie`, text: `offene ${FILES[f]}-Linie${rooks.length ? ` (${rooks.map((p) => SIDE[p.color] + ' ' + (p.type === 'q' ? 'Dame' : 'Turm') + ' ' + p.square).join(', ')})` : ' – noch von keinem Turm besetzt'}`, squares: [], file: FILES[f], occupied: rooks.length > 0 });
        for (const side of ['w', 'b']) {
          const r = rooks.filter((p) => p.color === side && p.type === 'r');
          if (r.length) add(side, { id: 'turm-offen', key: `turm-${FILES[f]}`, kind: 'plus', label: 'Turm auf offener Linie', text: `Turm auf der offenen ${FILES[f]}-Linie (${r.map((p) => p.square).join(', ')})`, squares: r.map((p) => p.square) });
        }
      } else {
        const side = w ? 'b' : 'w'; // halboffen für die Seite ohne eigenen Bauern
        const r = rooks.filter((p) => p.color === side && p.type === 'r');
        if (r.length) add(side, { id: 'turm-offen', key: `turm-${FILES[f]}`, kind: 'plus', label: 'Turm auf halboffener Linie', text: `Turm auf der halboffenen ${FILES[f]}-Linie (${r.map((p) => p.square).join(', ')})`, squares: r.map((p) => p.square) });
      }
    }
  }
  return out;
}

// Was ist durch einen Zug neu entstanden oder weggefallen? (Vergleich über die Schlüssel)
export function featureDiff(fenBefore, fenAfter) {
  const a = positionFeatures(fenBefore); const b = positionFeatures(fenAfter);
  const keys = (x) => new Set([...x.w, ...x.b, ...x.open].map((f) => (f.side || '-') + f.key));
  const ka = keys(a); const kb = keys(b);
  const list = (x) => [...x.w, ...x.b, ...x.open];
  return {
    added: list(b).filter((f) => !ka.has((f.side || '-') + f.key)),
    removed: list(a).filter((f) => !kb.has((f.side || '-') + f.key)),
    after: b,
  };
}

// Änderungen durch einen Zug in Worten aus Sicht der ziehenden Seite (für explain.js)
// liefert { pos: [...], neg: [...] } in der dritten Person ("erzeugt …")
export function structuralChanges(fenBefore, fenAfter, color) {
  const d = featureDiff(fenBefore, fenAfter);
  const pos = []; const neg = [];
  const opp = other(color);
  for (const f of d.added) {
    if (f.side === color && f.id === 'doppelbauer') neg.push(`erzeugt einen eigenen ${f.label}n auf der ${f.squares[0][0]}-Linie`);
    else if (f.side === color && f.id === 'isolani') neg.push(`lässt einen isolierten Bauern auf ${f.squares.join(', ')} entstehen`);
    else if (f.side === color && f.id === 'freibauer') pos.push(`schafft einen Freibauern auf ${f.squares[0]}`);
    else if (f.side === color && f.id === 'laeuferpaar') pos.push('sichert sich das Läuferpaar');
    else if (f.side === opp && f.id === 'doppelbauer') pos.push(`verursacht beim Gegner einen ${f.label}n auf der ${f.squares[0][0]}-Linie`);
    else if (f.side === opp && f.id === 'isolani') pos.push(`lässt beim Gegner einen isolierten Bauern auf ${f.squares.join(', ')} zurück`);
    else if (f.side === opp && f.id === 'laeuferpaar') neg.push('überlässt dem Gegner das Läuferpaar');
  }
  for (const f of d.removed) {
    if (f.side === color && f.id === 'laeuferpaar') neg.push('gibt das Läuferpaar ab');
  }
  return { pos, neg };
}

// Allgemeiner Plan aus den Merkmalen (Trainer-Hinweis, wenn keine Taktik ansteht).
// Faustregeln der Schachlehre, keine Engine-Aussage.
export function planAdvice(fen, color) {
  const F = positionFeatures(fen);
  const opp = other(color);
  const mine = F[color]; const theirs = F[opp];
  const has = (list, id) => list.find((f) => f.id === id);
  let f;
  if ((f = has(mine, 'entwicklung'))) return { text: `<b>Entwickle deine Leichtfiguren</b> – ${f.text.replace(/^Entwicklungsrückstand: /, '')}.`, squares: f.squares };
  if ((f = has(mine, 'koenig'))) return { text: `<b>Bring deinen König in Sicherheit</b> – ${f.text}.`, squares: f.squares };
  if ((f = mine.filter((x) => x.id === 'freibauer').sort((a, b) => b.adv - a.adv)[0]) && f.adv >= 5) return { text: `<b>Dein ${f.label} auf ${f.squares[0]}</b> ist eine Stärke: unterstütze ihn mit Figuren und schiebe ihn vor, wenn das Feld davor sicher ist.`, squares: f.squares };
  if ((f = theirs.filter((x) => x.id === 'freibauer').sort((a, b) => b.adv - a.adv)[0]) && f.adv >= 5) return { text: `<b>Blockiere den gegnerischen Freibauern auf ${f.squares[0]}</b> – am besten mit einer Leichtfigur auf dem Feld direkt davor.`, squares: f.squares };
  if ((f = has(theirs, 'isolani'))) {
    const s = f.squares[0]; const front = s[0] + (Number(s[1]) + (opp === 'w' ? 1 : -1));
    const onFront = new Chess(fen).get(front);
    if (!onFront || (onFront.color === color && onFront.type !== 'p')) return { text: `<b>Der Gegner hat einen isolierten Bauern auf ${s}.</b> Blockiere das Feld davor (${front}) – ideal für einen Springer – und greife den Bauern an.`, squares: [s, front] };
  }
  const free = F.open.find((o) => !o.occupied);
  if (free) return { text: `<b>Die ${free.file}-Linie ist offen</b> und noch frei: ein Turm gehört dorthin.`, squares: [] };
  if ((f = has(mine, 'laeuferpaar'))) return { text: '<b>Du hast das Läuferpaar.</b> In offenen Stellungen wirkt es am stärksten – öffne die Stellung, statt sie zu schließen.', squares: f.squares };
  if ((f = has(theirs, 'doppelbauer'))) return { text: `<b>Der Gegner hat einen ${f.label}n auf der ${f.squares[0][0]}-Linie.</b> Solche Bauern decken sich schlecht – sie sind ein Angriffsziel für später.`, squares: f.squares };
  return null;
}
