// LensoSchach – Partien als PGN exportieren (F330, D030) und eigene Partien importieren (Wunschkriterium)
// Export: Kopfzeilen nach dem PGN-Standard, Züge in internationaler Notation (der Standard verlangt sie),
// dazu – wenn die Partie ausgewertet ist – je Zug die Bewertung als {[%eval …]}, Zeichen ?!, ? und ?? als NAG
// und ein kurzer Kommentar des Trainers auf Deutsch mit dem besseren Zug.
// Import: eine oder mehrere Partien aus PGN-Text (etwa von Chess.com oder Lichess); Varianten und Kommentare
// werden übergangen, die Hauptzüge ausgewertet.
import { Chess } from './lib/chess.js';
import { germanSan } from './board.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MATE = 100000;
const NAG = { ungenau: '$6', fehler: '$2', patzer: '$4' };
const WORD = { ungenau: 'Ungenauigkeit', fehler: 'Fehler', patzer: 'Patzer' };
const q = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const pgnResult = (r) => (r === '½-½' ? '1/2-1/2' : r === '1-0' || r === '0-1' ? r : '*');
const fromPgnResult = (r) => (r === '1/2-1/2' ? '½-½' : r === '1-0' || r === '0-1' ? r : '*');
const evalTag = (v) => {
  if (v == null) return '';
  if (Math.abs(v) > MATE - 1000) { const n = MATE - Math.abs(v); return `[%eval #${v > 0 ? '' : '-'}${n}]`; }
  return `[%eval ${(v / 100).toFixed(2)}]`;
};
const pgnDate = (t) => { const d = new Date(t); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const TC = { '3+2': '180+2', '5+3': '300+3', '10+5': '600+5', '15+10': '900+10', '30+0': '1800' };

// game: Partiedatensatz der App; info(k): optional, liefert für Zug k { ready, next (Wert nach dem Zug, Sicht Weiß), j, best (uci), isBest }
export function exportPgn(game, info = null) {
  const startFen = game.startFen || START;
  const c = new Chess(startFen);
  const me = game.color === 'b' ? 'Schwarz' : 'Weiß';
  const comp = game.source === 'pgn' ? null : `LensoSchach, Stufe ${game.level}`;
  const h = game.headers || {};
  const head = {
    Event: h.Event || (game.task ? `LensoSchach – ${game.task}` : 'LensoSchach – Partie gegen den Computer'),
    Site: h.Site || 'LensoSchach',
    Date: h.Date || pgnDate(game.date || game.id),
    Round: h.Round || '-',
    White: h.White || (game.color === 'w' ? 'Du' : comp),
    Black: h.Black || (game.color === 'b' ? 'Du' : comp),
    Result: pgnResult(game.result),
  };
  if (game.tc || h.TimeControl) head.TimeControl = h.TimeControl || TC[game.tc] || '-';
  if (startFen !== START) { head.SetUp = '1'; head.FEN = startFen; }
  if (game.reason && !h.Termination) head.Termination = /Zeit/.test(game.reason) ? 'time forfeit' : game.reason === 'Aufgegeben' ? 'normal' : 'normal';
  if (info) head.Annotator = 'LensoSchach (Stockfish 19)';
  const lines = Object.entries(head).map(([k, v]) => `[${k} "${q(v)}"]`);
  if (game.reason) lines.push(`[LensoReason "${q(game.reason)}"]`);
  if (!game.source) lines.push(`[LensoColor "${me}"]`);
  const toks = [];
  const moves = game.moves || [];
  let needNo = true; // nach einem Kommentar braucht ein schwarzer Zug die Form „12...“
  for (let i = 0; i < moves.length; i++) {
    const turn = c.turn(); const no = c.moveNumber();
    let m; try { m = c.move(moves[i]); } catch (_) { break; }
    if (turn === 'w') toks.push(`${no}.`); else if (needNo) toks.push(`${no}...`);
    toks.push(m.san); needNo = false;
    const I = info ? info(i + 1) : null;
    if (I && I.ready) {
      if (I.j) toks.push(NAG[I.j]);
      let txt = evalTag(I.next);
      if (I.j && I.best && !I.isBest) {
        let bestSan = null;
        try { bestSan = new Chess(m.before).move({ from: I.best.slice(0, 2), to: I.best.slice(2, 4), promotion: I.best[4] }).san; } catch (_) { /* unbekannt */ }
        if (bestSan) txt += ` ${WORD[I.j]}. Besser war ${no}${turn === 'w' ? '.' : '…'} ${germanSan(bestSan)}.`;
      }
      toks.push(`{${txt.trim()}}`); needNo = true;
    }
  }
  toks.push(head.Result);
  // Zeilen auf höchstens 80 Zeichen umbrechen
  const out = []; let line = '';
  for (const t of toks) { if (line && (line + ' ' + t).length > 80) { out.push(line); line = t; } else line = line ? `${line} ${t}` : t; }
  if (line) out.push(line);
  return `${lines.join('\n')}\n\n${out.join('\n')}\n`;
}

// Zerlegt PGN-Text in einzelne Partien
export function splitPgn(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n').replace(/^﻿/, '').trim();
  if (!t) return [];
  const parts = t.split(/\n\s*\n(?=\[)/);
  return parts.map((p) => p.trim()).filter(Boolean);
}

// Liest eine Partie; liefert { ok, headers, startFen, moves (SAN), result, error }
export function readPgn(one) {
  if (!/\d+\s*\./.test(one)) return { ok: false, error: 'Das sieht nicht nach einer PGN aus: Es fehlen nummerierte Züge wie „1. e4 e5 2. Sf3“.' };
  const c = new Chess();
  // Deutsche Figurenbuchstaben (D, T, L, S) in den Zügen werden bei Bedarf übersetzt
  const german = (t) => t.replace(/^(\s*\[[^\]]*\]\s*)*/, (hd) => hd + '\u0000').split('\u0000').map((part, i) => (i === 0 ? part : part.replace(/\{[^}]*\}|\b([DTLS])(?=[a-h1-8x])|=([DTLS])/g, (m, p1, p2) => (p1 ? { D: 'Q', T: 'R', L: 'B', S: 'N' }[p1] : p2 ? `=${{ D: 'Q', T: 'R', L: 'B', S: 'N' }[p2]}` : m)))).join('');
  try { c.loadPgn(one); } catch (e0) {
    try { c.loadPgn(german(one)); return readPgnDone(c); } catch (_) { /* Meldung zum Original */ }
    const e = e0;
    const m = /Invalid move in PGN: (\S+)/.exec(e.message || '');
    return { ok: false, error: m ? `Der Zug „${germanSan(m[1])}“ ist in der Partie nicht möglich; die PGN ist fehlerhaft.` : 'Diese PGN ist nicht lesbar.' };
  }
  return readPgnDone(c);
}
function readPgnDone(c) {
  const headers = c.getHeaders ? c.getHeaders() : {};
  const moves = c.history();
  if (!moves.length) return { ok: false, error: 'Die PGN enthält keine Züge.' };
  const startFen = headers.FEN || START;
  let result = fromPgnResult(headers.Result);
  let reason = '';
  if (c.isCheckmate()) { result = c.turn() === 'w' ? '0-1' : '1-0'; reason = 'Schachmatt'; }
  else if (c.isStalemate()) { result = '½-½'; reason = 'Patt'; }
  return { ok: true, headers, startFen, moves, result, reason };
}

// Kurzbeschreibung einer gelesenen Partie für die Auswahl
export function describe(r) {
  const h = r.headers || {};
  const who = [h.White, h.Black].map((x) => (x && x !== '?' ? x : null));
  const date = h.Date && !/\?/.test(h.Date) ? h.Date.replace(/^(\d{4})\.(\d{2})\.(\d{2})$/, '$3.$2.$1') : '';
  return `${who[0] || 'Weiß'} – ${who[1] || 'Schwarz'}${date ? `, ${date}` : ''} · ${Math.ceil(r.moves.length / 2)} Züge · ${r.result === '*' ? 'ohne Ergebnis' : r.result}`;
}
