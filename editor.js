// LensoSchach – Stellungseditor (F110) und Prüfung eigener Ausgangsstellungen (F320)
// Figuren frei setzen, FEN ein- und auslesen. Eine Stellung gilt als spielbar, wenn chess.js sie annimmt und
// zusätzlich: je ein König, keine Bauern auf der 1. oder 8. Reihe, höchstens 16 Steine und 8 Bauern je Seite,
// die Seite, die nicht am Zug ist, steht nicht im Schach. Rochaderechte, die nicht zu König und Turm passen,
// streicht der Editor; ein En-passant-Feld übernimmt er nur, wenn es zur Stellung passt.
import { Chess } from './lib/chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';
const NAMES = { k: 'König', q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer', p: 'Bauer' };

// Brett als Objekt Feld -> Figur ('wK', 'bP' …)
export function boardFromFen(fen) {
  const pos = {}; const rows = fen.trim().split(/\s+/)[0].split('/');
  if (rows.length !== 8) return null;
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/[1-8]/.test(ch)) { f += Number(ch); continue; }
      if (!/[kqrbnpKQRBNP]/.test(ch) || f > 7) return null;
      pos[FILES[f] + (8 - r)] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase(); f++;
    }
    if (f !== 8) return null;
  }
  return pos;
}
function placement(pos) {
  const rows = [];
  for (let r = 8; r >= 1; r--) {
    let row = ''; let empty = 0;
    for (const f of FILES) {
      const p = pos[f + r];
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += p[0] === 'w' ? p[1] : p[1].toLowerCase();
    }
    rows.push(row + (empty || ''));
  }
  return rows.join('/');
}
// Rochaderechte, die zu König und Turm auf ihren Ausgangsfeldern passen
function possibleCastling(pos) {
  let c = '';
  if (pos.e1 === 'wK') { if (pos.h1 === 'wR') c += 'K'; if (pos.a1 === 'wR') c += 'Q'; }
  if (pos.e8 === 'bK') { if (pos.h8 === 'bR') c += 'k'; if (pos.a8 === 'bR') c += 'q'; }
  return c;
}

// Prüft eine FEN; liefert { ok, fen (bereinigt), error, warn }
export function checkFen(input) {
  const raw = String(input || '').trim().replace(/\s+/g, ' ');
  if (!raw) return { ok: false, error: 'Bitte eine Stellung eingeben.' };
  const parts = raw.split(' ');
  const pos = boardFromFen(parts[0]);
  if (!pos) return { ok: false, error: 'Die Figurenstellung der FEN ist nicht lesbar (acht Reihen mit je acht Feldern).' };
  const turn = (parts[1] || 'w').toLowerCase();
  if (turn !== 'w' && turn !== 'b') return { ok: false, error: 'Am Zug muss „w“ (Weiß) oder „b“ (Schwarz) stehen.' };
  const count = (c, t) => Object.values(pos).filter((p) => p === c + t).length;
  for (const [c, name] of [['w', 'Weiß'], ['b', 'Schwarz']]) {
    if (count(c, 'K') !== 1) return { ok: false, error: `${name} braucht genau einen König.` };
    const all = Object.values(pos).filter((p) => p[0] === c).length;
    if (all > 16) return { ok: false, error: `${name} hat mehr als 16 Steine.` };
    if (count(c, 'P') > 8) return { ok: false, error: `${name} hat mehr als acht Bauern.` };
  }
  for (const [sq, p] of Object.entries(pos)) if (p[1] === 'P' && (sq[1] === '1' || sq[1] === '8')) return { ok: false, error: `Auf ${sq} steht ein Bauer – Bauern können nicht auf der 1. oder 8. Reihe stehen.` };
  const allowed = possibleCastling(pos);
  const castling = [...(parts[2] && parts[2] !== '-' ? parts[2] : '')].filter((ch) => allowed.includes(ch)).join('') || '-';
  let ep = parts[3] && /^[a-h][36]$/.test(parts[3]) ? parts[3] : '-';
  const half = /^\d+$/.test(parts[4] || '') ? parts[4] : '0';
  const full = /^[1-9]\d*$/.test(parts[5] || '') ? parts[5] : '1';
  // Die Seite, die nicht am Zug ist, darf nicht im Schach stehen
  try {
    const other = new Chess(`${placement(pos)} ${turn === 'w' ? 'b' : 'w'} - - 0 1`, { skipValidation: true });
    if (other.inCheck ? other.inCheck() : other.isCheck()) return { ok: false, error: `${turn === 'w' ? 'Schwarz' : 'Weiß'} steht im Schach, obwohl ${turn === 'w' ? 'Weiß' : 'Schwarz'} am Zug ist.` };
  } catch (_) { /* unten prüft chess.js */ }
  let fen = `${placement(pos)} ${turn} ${castling} ${ep} ${half} ${full}`;
  let c;
  try { c = new Chess(fen); } catch (_) {
    ep = '-'; fen = `${placement(pos)} ${turn} ${castling} - ${half} ${full}`;
    try { c = new Chess(fen); } catch (e) { return { ok: false, error: 'Diese Stellung ist nicht zulässig.' }; }
  }
  let warn = '';
  if (c.isCheckmate()) warn = 'In dieser Stellung ist die Seite am Zug bereits matt.';
  else if (c.isStalemate()) warn = 'In dieser Stellung ist die Seite am Zug patt.';
  else if (c.isInsufficientMaterial()) warn = 'Mit diesem Material kann keine Seite mehr mattsetzen.';
  const dropped = parts[2] && parts[2] !== '-' && castling.length < parts[2].length ? ' Rochaderechte ohne König oder Turm auf dem Ausgangsfeld wurden gestrichen.' : '';
  return { ok: !c.isGameOver(), fen: c.fen(), error: c.isGameOver() ? warn : '', warn: [c.isGameOver() ? '' : warn, dropped.trim()].filter(Boolean).join(' ') };
}

export class Editor {
  // dlg: das <dialog>-Element; onApply(fen) wird mit einer geprüften FEN aufgerufen
  constructor(dlg, { onApply }) {
    this.dlg = dlg; this.onApply = onApply; this.pos = {}; this.sel = 'wP'; this.flip = false;
    this.$ = (s) => dlg.querySelector(s);
    const pal = this.$('.ed-palette');
    pal.innerHTML = ['w', 'b'].map((c) => ['K', 'Q', 'R', 'B', 'N', 'P'].map((t) => `<button type="button" class="ed-pc" data-pc="${c}${t}" aria-pressed="false" title="${c === 'w' ? 'Weiß' : 'Schwarz'}: ${NAMES[t.toLowerCase()]}"><img src="pieces/${c}${t}.svg" alt="${c === 'w' ? 'Weiß' : 'Schwarz'}: ${NAMES[t.toLowerCase()]}"></button>`).join('')).join('')
      + '<button type="button" class="ed-pc ed-erase" data-pc="x" aria-pressed="false" title="Figur entfernen">✕<span class="sr">Figur entfernen</span></button>';
    pal.addEventListener('click', (e) => { const b = e.target.closest('[data-pc]'); if (b) this.select(b.dataset.pc); });
    this.$('.ed-board').addEventListener('click', (e) => { const b = e.target.closest('[data-sq]'); if (b) this.put(b.dataset.sq); });
    this.$('.ed-board').addEventListener('contextmenu', (e) => { const b = e.target.closest('[data-sq]'); if (b) { e.preventDefault(); delete this.pos[b.dataset.sq]; this.sync(); } });
    this.$('[data-ed="start"]').onclick = () => this.load(START_FEN);
    this.$('[data-ed="clear"]').onclick = () => { this.pos = { e1: 'wK', e8: 'bK' }; this.sync(); };
    this.$('[data-ed="flip"]').onclick = () => { this.flip = !this.flip; this.render(); };
    dlg.querySelectorAll('input[name=ed-turn], input[name=ed-castle]').forEach((i) => i.addEventListener('change', () => this.sync()));
    this.$('#ed-fen').addEventListener('change', () => { if (!this.load(this.$('#ed-fen').value, true)) this.msg('Diese FEN ist nicht lesbar.', true); });
    this.$('#ed-apply').onclick = () => {
      const r = checkFen(this.fen());
      if (!r.ok) { this.msg(r.error, true); return; }
      this.dlg.close(); this.onApply(r.fen);
    };
    this.select('wP');
  }
  open(fen) { this.load(fen && boardFromFen(fen) ? fen : START_FEN); this.dlg.showModal(); }
  load(fen, keepMsg) {
    const pos = boardFromFen(fen || ''); if (!pos) return false;
    const p = fen.trim().split(/\s+/);
    this.pos = pos;
    this.dlg.querySelector(`input[name=ed-turn][value="${p[1] === 'b' ? 'b' : 'w'}"]`).checked = true;
    const cr = p[2] || '-';
    this.dlg.querySelectorAll('input[name=ed-castle]').forEach((i) => { i.checked = cr.includes(i.value); });
    this.ep = p[3] && p[3] !== '-' ? p[3] : '-';
    this.sync(keepMsg); return true;
  }
  select(pc) {
    this.sel = pc;
    this.dlg.querySelectorAll('.ed-pc').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pc === pc)));
  }
  put(sq) {
    if (this.sel === 'x' || this.pos[sq] === this.sel) delete this.pos[sq];
    else {
      if (this.sel[1] === 'K') for (const [s, p] of Object.entries(this.pos)) if (p === this.sel) delete this.pos[s]; // ein König je Farbe
      this.pos[sq] = this.sel;
    }
    this.ep = '-'; this.sync();
  }
  fen() {
    const turn = this.dlg.querySelector('input[name=ed-turn]:checked')?.value || 'w';
    const cr = [...this.dlg.querySelectorAll('input[name=ed-castle]:checked')].map((i) => i.value).join('') || '-';
    return `${placement(this.pos)} ${turn} ${cr} ${this.ep || '-'} 0 1`;
  }
  sync(keepMsg) {
    // Rochade-Kästchen nur, wenn König und Turm auf den Ausgangsfeldern stehen
    const allowed = possibleCastling(this.pos);
    this.dlg.querySelectorAll('input[name=ed-castle]').forEach((i) => { i.disabled = !allowed.includes(i.value); if (i.disabled) i.checked = false; });
    this.render();
    const r = checkFen(this.fen());
    this.$('#ed-fen').value = r.ok || r.fen ? (r.fen || this.fen()) : this.fen();
    if (!keepMsg) this.msg(r.ok ? (r.warn || 'Stellung in Ordnung.') : r.error, !r.ok);
    this.$('#ed-apply').disabled = !r.ok;
  }
  msg(t, bad) { const m = this.$('#ed-msg'); m.textContent = t; m.className = `fine ed-msg ${bad ? 'no' : 'ok'}`; }
  render() {
    const ranks = this.flip ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
    const files = this.flip ? [...FILES].reverse() : [...FILES];
    let h = '';
    for (const r of ranks) for (const f of files) {
      const sq = f + r; const p = this.pos[sq]; const light = (FILES.indexOf(f) + r) % 2 === 1;
      const label = p ? `${sq}: ${p[0] === 'w' ? 'Weiß' : 'Schwarz'} ${NAMES[p[1].toLowerCase()]}` : `${sq}: leer`;
      h += `<button type="button" class="ed-sq ${light ? 'light' : 'dark'}" data-sq="${sq}" aria-label="${label}">${p ? `<img src="pieces/${p}.svg" alt="">` : ''}${f === files[0] ? `<span class="ed-cr">${r}</span>` : ''}${r === ranks[7] ? `<span class="ed-cf">${f}</span>` : ''}</button>`;
    }
    this.$('.ed-board').innerHTML = h;
  }
}
