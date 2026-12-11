// LensoSchach – Brettkomponente (F010–F110)
// Zeigt eine Stellung, nimmt Züge per Ziehen oder Klicken an, markiert legale
// Zielfelder, den letzten Zug und ein Schach, zeichnet Pfeile (Rechtsklick).

const FILES = 'abcdefgh';
const PIECE_NAMES = { k: 'König', q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer', p: 'Bauer' };

export function parseFenBoard(fen) {
  const map = new Map();
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const color = ch === ch.toUpperCase() ? 'w' : 'b';
      map.set(FILES[f] + (8 - r), color + ch.toUpperCase());
      f++;
    }
  });
  return map;
}

export class Board {
  constructor(el, opts = {}) {
    this.el = el;
    this.opts = Object.assign({
      orientation: 'w', showLegal: true, coords: true, animate: true,
      legalMoves: () => [],            // (square) => [{to, promotion}]
      canPick: () => false,            // (square, pieceCode) => bool
      onMove: () => false,             // (from, to, promotion) => bool | Promise<bool>
    }, opts);
    this.pieces = new Map();           // square -> img
    this.marks = { arrows: new Set(), circles: new Set() };
    this.selected = null;
    this.interactive = true;
    this.build();
  }

  build() {
    const el = this.el;
    el.classList.add('board');
    el.setAttribute('role', 'application');
    el.setAttribute('aria-label', 'Schachbrett');
    el.innerHTML = '<div class="b-squares"></div><div class="b-pieces"></div>' +
      '<svg class="b-marks" viewBox="0 0 8 8" aria-hidden="true"><defs><marker id="' + this.uid('ah') +
      '" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto-start-reverse">' +
      '<path d="M0 0L10 5L0 10z" class="b-arrowhead"/></marker><marker id="' + this.uid('ahb') +
      '" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto-start-reverse">' +
      '<path d="M0 0L10 5L0 10z" class="b-arrowhead bad"/></marker></defs><g class="b-mark-layer"></g></svg>' +
      '<div class="b-promo" hidden></div>';
    this.sqLayer = el.querySelector('.b-squares');
    this.pcLayer = el.querySelector('.b-pieces');
    this.markLayer = el.querySelector('.b-mark-layer');
    this.promoEl = el.querySelector('.b-promo');
    this.squares = new Map();
    for (let i = 0; i < 64; i++) {
      const d = document.createElement('div');
      d.className = 'b-sq';
      this.sqLayer.appendChild(d);
    }
    this.layoutSquares();
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMoveEvt(e));
    el.addEventListener('pointerup', (e) => this.onUp(e));
    el.addEventListener('pointercancel', () => this.cancelDrag());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  uid(p) { this._uid = this._uid || Math.random().toString(36).slice(2, 8); return p + '-' + this._uid; }

  // Feldnamen in Bildschirmreihenfolge (oben links zuerst)
  screenSquares() {
    const out = [];
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) out.push(this.sqAt(col, row));
    return out;
  }
  sqAt(col, row) {
    const w = this.opts.orientation === 'w';
    return FILES[w ? col : 7 - col] + (w ? 8 - row : row + 1);
  }
  colRow(sq) {
    const f = FILES.indexOf(sq[0]); const r = Number(sq[1]);
    return this.opts.orientation === 'w' ? [f, 8 - r] : [7 - f, r - 1];
  }

  layoutSquares() {
    this.squares.clear();
    const list = this.screenSquares();
    [...this.sqLayer.children].forEach((d, i) => {
      const sq = list[i];
      const light = (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 0; // a1 dunkel, h1 hell
      d.className = 'b-sq ' + (light ? 'light' : 'dark');
      d.dataset.sq = sq;
      d.innerHTML = '';
      if (this.opts.coords) {
        const [col, row] = this.colRow(sq);
        if (row === 7) d.insertAdjacentHTML('beforeend', `<span class="b-cf">${sq[0]}</span>`);
        if (col === 0) d.insertAdjacentHTML('beforeend', `<span class="b-cr">${sq[1]}</span>`);
      }
      this.squares.set(sq, d);
    });
  }

  setOrientation(o) {
    if (o === this.opts.orientation) return;
    this.opts.orientation = o;
    this.layoutSquares();
    for (const [sq, img] of this.pieces) this.place(img, sq, false);
    this.applyHighlights();
    this.drawMarks();
  }
  flip() { this.setOrientation(this.opts.orientation === 'w' ? 'b' : 'w'); }
  setOption(k, v) { this.opts[k] = v; if (k === 'coords') this.layoutSquares(), this.applyHighlights(); }

  place(img, sq, animate) {
    const [col, row] = this.colRow(sq);
    img.classList.toggle('anim', !!animate && this.opts.animate);
    img.style.transform = `translate(${col * 100}%, ${row * 100}%)`;
  }

  // Stellung setzen; vorhandene Figuren werden möglichst wiederverwendet,
  // damit der Zug sichtbar gleitet.
  setPosition(fen, { animate = true } = {}) {
    this.fen = fen;
    this.el.dataset.fen = fen; // für automatische Tests (T5)
    const target = parseFenBoard(fen);
    const old = new Map(this.pieces);
    const next = new Map();
    for (const [sq, code] of target) {
      const img = old.get(sq);
      if (img && img.dataset.code === code) { next.set(sq, img); old.delete(sq); target.delete(sq); }
    }
    for (const [sq, code] of target) {
      let found = null; let dist = 99;
      for (const [osq, img] of old) {
        if (img.dataset.code !== code) continue;
        const d = Math.abs(FILES.indexOf(osq[0]) - FILES.indexOf(sq[0])) + Math.abs(osq[1] - sq[1]);
        if (d < dist) { dist = d; found = osq; }
      }
      let img;
      if (found) { img = old.get(found); old.delete(found); this.place(img, sq, animate); }
      else { img = this.makePiece(code); this.place(img, sq, false); }
      next.set(sq, img);
    }
    for (const img of old.values()) img.remove();
    this.pieces = next;
    this.select(null);
  }

  makePiece(code) {
    const img = document.createElement('img');
    img.className = 'b-pc';
    img.src = `pieces/${code}.svg`;
    const t = code[1].toLowerCase();
    img.alt = (code[0] === 'w' ? (t === 'q' ? 'weiße ' : 'weißer ') : (t === 'q' ? 'schwarze ' : 'schwarzer ')) + PIECE_NAMES[t];
    img.dataset.code = code;
    img.draggable = false;
    this.pcLayer.appendChild(img);
    return img;
  }

  setHighlights(h = {}) { this.hl = h; this.applyHighlights(); }
  applyHighlights() {
    const h = this.hl || {};
    for (const [sq, d] of this.squares) {
      d.classList.toggle('last', !!h.last && (h.last[0] === sq || h.last[1] === sq));
      d.classList.toggle('check', h.check === sq);
      d.classList.toggle('good', h.good === sq || !!h.goods?.includes(sq));
      d.classList.toggle('bad', h.bad === sq || !!h.bads?.includes(sq));
      d.classList.toggle('mark', !!h.marks?.includes(sq));
      d.classList.toggle('sel', this.selected === sq);
      d.classList.remove('dot', 'cap');
    }
    if (this.selected && this.opts.showLegal) {
      for (const m of this.targets) {
        const d = this.squares.get(m);
        if (d) d.classList.add(this.pieces.has(m) ? 'cap' : 'dot');
      }
    }
  }

  setInteractive(v) { this.interactive = v; this.el.classList.toggle('locked', !v); if (!v) this.select(null); }

  select(sq) {
    this.selected = sq;
    this.targets = sq ? [...new Set(this.opts.legalMoves(sq).map((m) => m.to))] : [];
    this.applyHighlights();
  }

  squareFromEvent(e) {
    const r = this.el.getBoundingClientRect();
    const col = Math.floor(((e.clientX - r.left) / r.width) * 8);
    const row = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return this.sqAt(col, row);
  }

  onDown(e) {
    if (!this.promoEl.hidden) return;
    const sq = this.squareFromEvent(e);
    if (!sq) return;
    if (e.button === 2) { this.markStart = sq; return; }
    if (e.button !== 0) return;
    if (this.marks.arrows.size || this.marks.circles.size) { this.marks.arrows.clear(); this.marks.circles.clear(); this.drawMarks(); }
    if (!this.interactive) return;
    if (this.opts.onSquareClick) { this.opts.onSquareClick(sq); return; }
    const img = this.pieces.get(sq);
    if (this.selected && this.selected !== sq && this.targets.includes(sq)) {
      this.tryMove(this.selected, sq);
      return;
    }
    if (img && this.opts.canPick(sq, img.dataset.code)) {
      if (this.selected === sq) { this.pendingDeselect = true; } else { this.select(sq); this.pendingDeselect = false; }
      this.drag = { sq, img, x: e.clientX, y: e.clientY, moving: false };
      this.el.setPointerCapture(e.pointerId);
    } else {
      this.select(null);
    }
  }

  onMoveEvt(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.moving && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    d.moving = true;
    const r = this.el.getBoundingClientRect();
    const size = r.width / 8;
    d.img.classList.remove('anim');
    d.img.classList.add('dragging');
    d.img.style.transform = `translate(${e.clientX - r.left - size / 2}px, ${e.clientY - r.top - size / 2}px)`;
  }

  onUp(e) {
    if (e.button === 2) {
      const sq = this.squareFromEvent(e);
      if (this.markStart && sq) this.toggleMark(this.markStart, sq);
      this.markStart = null;
      return;
    }
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    d.img.classList.remove('dragging');
    const sq = this.squareFromEvent(e);
    if (d.moving) {
      if (sq && sq !== d.sq && this.targets.includes(sq)) { this.tryMove(d.sq, sq); return; }
      this.place(d.img, d.sq, true);
      if (sq !== d.sq) this.select(null);
    } else if (this.pendingDeselect) {
      this.select(null);
    }
  }

  cancelDrag() {
    if (this.drag) { this.drag.img.classList.remove('dragging'); this.place(this.drag.img, this.drag.sq, true); }
    this.drag = null;
  }

  async tryMove(from, to) {
    const moves = this.opts.legalMoves(from).filter((m) => m.to === to);
    if (!moves.length) { this.select(null); return; }
    let promotion;
    if (moves.some((m) => m.promotion)) {
      promotion = await this.askPromotion(to, this.pieces.get(from).dataset.code[0]);
      if (!promotion) { this.place(this.pieces.get(from), from, true); this.select(null); return; }
    }
    this.select(null);
    const ok = await this.opts.onMove(from, to, promotion);
    if (!ok) { const img = this.pieces.get(from); if (img) this.place(img, from, true); }
  }

  // Auswahl der Umwandlungsfigur (F040): D, T, L, S
  askPromotion(to, color) {
    return new Promise((resolve) => {
      const [col, row] = this.colRow(to);
      const down = row === 0;
      const el = this.promoEl;
      el.innerHTML = '';
      ['q', 'n', 'r', 'b'].forEach((p, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'b-promo-btn';
        b.style.left = `${col * 12.5}%`;
        b.style.top = `${(down ? i : 7 - i) * 12.5}%`;
        b.innerHTML = `<img src="pieces/${color}${p.toUpperCase()}.svg" alt="">`;
        b.setAttribute('aria-label', 'Umwandlung in ' + PIECE_NAMES[p]);
        b.onclick = (ev) => { ev.stopPropagation(); close(p); };
        el.appendChild(b);
      });
      const close = (p) => { el.hidden = true; el.onclick = null; resolve(p); };
      el.onclick = () => close(null);
      el.hidden = false;
    });
  }

  toggleMark(a, b) {
    const key = a + b;
    const set = a === b ? this.marks.circles : this.marks.arrows;
    const k = a === b ? a : key;
    if (set.has(k)) set.delete(k); else set.add(k);
    this.drawMarks();
  }
  setArrows(list = []) {
    // Pfeil: [von, nach] oder [von, nach, 'bad'] für einen roten Pfeil (gespielter Fehler)
    this.marks.arrows = new Set(list.map(([a, b, kind]) => a + b + (kind ? ':' + kind : '')));
    this.el.dataset.arrows = [...this.marks.arrows].join(' '); // für automatische Tests
    this.marks.circles.clear();
    this.drawMarks();
  }
  drawMarks() {
    const c = (sq) => { const [col, row] = this.colRow(sq); return [col + 0.5, row + 0.5]; };
    let s = '';
    for (const sq of this.marks.circles) { const [x, y] = c(sq); s += `<circle cx="${x}" cy="${y}" r="0.44" class="b-circle"/>`; }
    for (const k of this.marks.arrows) {
      const [x1, y1] = c(k.slice(0, 2)); const [x2, y2] = c(k.slice(2, 4));
      const bad = k.endsWith(':bad');
      const len = Math.hypot(x2 - x1, y2 - y1); const sh = 0.32 / len;
      s += `<line x1="${x1}" y1="${y1}" x2="${x2 - (x2 - x1) * sh}" y2="${y2 - (y2 - y1) * sh}" class="b-arrow${bad ? ' bad' : ''}" marker-end="url(#${this.uid(bad ? 'ahb' : 'ah')})"/>`;
    }
    this.markLayer.innerHTML = s;
  }
}

// Deutsche Kurznotation (F060): S, L, T, D, K; Rochade als 0-0
export function germanSan(san) {
  if (san.startsWith('O-O')) return san.replace(/O/g, '0');
  return san.replace(/[NBRQK]/g, (c) => ({ N: 'S', B: 'L', R: 'T', Q: 'D', K: 'K' }[c]));
}
