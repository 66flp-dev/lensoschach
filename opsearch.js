// LensoSchach – Eröffnungssuche (F295) und Theorieabgleich mit der Sammlung D050 (F294).
// Sucht nach Eröffnungsname (deutsch oder englisch), ECO-Code oder Zugfolge (deutsche oder englische
// Figurenbuchstaben, mit oder ohne Zugnummern). Grundlage ist openings/search.json (scripts/build_search.mjs):
// die Sammlung lichess-org/chess-openings (CC0) und die Stellungen aus Block D. Die Datei wird erst geladen,
// wenn die Suche oder der Theorieabgleich sie braucht.
import { Chess } from './lib/chess.js';
import { germanSan } from './board.js';
import { posHash } from './poshash.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX = 25;
const norm = (s) => String(s).toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const normAe = (s) => norm(String(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue'));
const label = (ply, san) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'} ${germanSan(san)}`;
export const seqText = (sans) => sans.map((s, i) => (i % 2 ? '' : `${i / 2 + 1}. `) + germanSan(s)).join(' ');
const PIECE = { K: 'K', D: 'Q', T: 'R', L: 'B', S: 'N', Q: 'Q', R: 'R', B: 'B', N: 'N' };
const MOVE_RE = /^(?:[KDTLSQRBNktlsqrn]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[DTLSQRBNdtlsqrbn])?|[KDTLSQRBN]?[a-h][1-8]-?x?[a-h][1-8](?:=?[DTLSQRBN])?|[O0o]-[O0o](?:-[O0o])?)[+#!?]*$/;
const ECO_RE = /^[a-e]\d\d$/i;

// Zerlegt eine Eingabe in Zugtexte; null, wenn sie nicht wie eine Zugfolge aussieht.
export function moveTokens(q) {
  const t = q.replace(/…/g, ' ').replace(/\d+\s*\.(?:\s*\.\.)?/g, ' ').split(/[\s,;]+/).filter((x) => x && !/^\d+$/.test(x));
  return t.length && t.every((x) => MOVE_RE.test(x) && !ECO_RE.test(x)) ? t : null;
}
// Spielt die Zugtexte von der Grundstellung aus; bricht beim ersten unmöglichen Zug ab.
export function playTokens(toks) {
  const c = new Chess(); const sans = []; const fens = [c.fen()]; const lasts = [null];
  for (const [i, raw] of toks.entries()) {
    let t = raw.replace(/[+#!?]+$/, '').replace(/^[0o]-[0o]-[0o]$/i, 'O-O-O').replace(/^[0o]-[0o]$/i, 'O-O');
    if (/^[ktlsqrn]./.test(t) && t.length > 2) t = t[0].toUpperCase() + t.slice(1);
    t = t.replace(/^[DTLS]/, (p) => PIECE[p]).replace(/^([a-h](?:x[a-h])?[18])=?([DTLSQRBNdtlsqrbn])$/, (_, a, p) => `${a}=${PIECE[p.toUpperCase()]}`);
    let m = null;
    try { m = c.move(t); } catch (_) { m = null; }
    if (!m) {
      const la = /^[KQRBN]?([a-h][1-8])-?x?([a-h][1-8])(?:=?([QRBN]))?$/.exec(t);
      if (la) {
        const pc = c.get(la[1]); const promo = pc?.type === 'p' && /[18]$/.test(la[2]) ? (la[3] || 'Q').toLowerCase() : undefined;
        try { m = c.move({ from: la[1], to: la[2], promotion: promo }); } catch (_) { m = null; }
      }
    }
    if (!m) return { sans, fens, lasts, error: `„${raw}“ (Halbzug ${i + 1}) ist in dieser Stellung nicht möglich.` };
    sans.push(m.san); fens.push(c.fen()); lasts.push([m.from, m.to]);
  }
  return { sans, fens, lasts, error: null };
}

export class OpSearch {
  constructor({ openings, newBoard, startGame }) {
    Object.assign(this, { openings, startGame });
    this.ready = false; this.cur = null;
    this.el = document.createElement('div'); this.el.className = 'op-search';
    this.el.innerHTML = `<label class="kicker" for="op-q">Eröffnung suchen</label>
      <input id="op-q" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"
        placeholder="Name, ECO-Code oder Züge" aria-describedby="op-q-hint">
      <p class="fine" id="op-q-hint">Zum Beispiel „Najdorf“, „B90“ oder „1. e4 c5 2. Sf3“. Durchsucht Block D und die Sammlung D050 mit rund 3 900 benannten Varianten.</p>
      <div class="op-q-detail" hidden><div class="op-q-board"></div><div class="op-q-info" aria-live="polite"></div></div>
      <div class="op-q-list" aria-live="polite"></div>`;
    this.input = this.el.querySelector('#op-q');
    this.detail = this.el.querySelector('.op-q-detail');
    this.info = this.el.querySelector('.op-q-info');
    this.list = this.el.querySelector('.op-q-list');
    this.board = newBoard(this.el.querySelector('.op-q-board'), { showLegal: false });
    this.input.addEventListener('focus', () => this.load());
    this.input.addEventListener('input', () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), 150); });
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(this.timer); this.run(); } });
    this.el.addEventListener('click', (e) => this.click(e));
  }

  // Block D wird bei jeder Aktualisierung der Lernübersicht neu gezeichnet; das Suchfeld bleibt dasselbe Element.
  mount(slot) { if (slot && slot !== this.el) slot.replaceWith(this.el); }

  load() {
    if (!this.loading) {
      this.loading = fetch('openings/search.json').then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then((D) => { this.prepare(D); this.onLoad?.(); return true; })
        .catch((e) => { console.error(e); this.loading = null; return false; });
    }
    return this.loading;
  }
  prepare(D) {
    this.rows = D.d.map(([eco, en, de, san, h]) => ({ eco, en, de, san, h, n: san.split(' ').length,
      t: `${norm(de || '')} ${normAe(de || '')} ${norm(en)}` }));
    this.byHash = new Map();
    for (const r of this.rows) { const o = this.byHash.get(r.h); if (!o || o.n > r.n) this.byHash.set(r.h, r); }
    this.known = new Set(D.k.split(' '));
    this.ids = D.ids; this.comp = D.c;
    this.ready = true;
  }
  name(r) { return r.de || r.en; }
  // Kurzname einer Fortsetzung: nur der Teil, der zum Namen der Ausgangsstellung hinzukommt
  shortName(r, base) {
    if (base && r !== base) {
      if (this.name(r) === this.name(base)) return '';
      if (r.de && base.de && r.de.startsWith(base.de + ', ')) return r.de.slice(base.de.length + 2);
      if (!r.de && r.en.startsWith(base.en + ', ')) return r.en.slice(base.en.length + 2);
    }
    return this.name(r);
  }
  // Fortsetzungen aus einer Stellung, die in der Sammlung stehen: zuerst solche aus Block D, dann benannte
  continuations(fen) {
    const c = new Chess(fen); const out = [];
    for (const m of c.moves({ verbose: true })) {
      c.move(m.san); const h = posHash(c.fen()); c.undo();
      if (this.known.has(h)) out.push({ san: m.san, r: this.byHash.get(h) || null, comp: !!this.comp[h] });
    }
    const rank = (x) => (x.comp ? 0 : x.r?.de ? 1 : x.r ? 2 : 3);
    return out.sort((a, b) => rank(a) - rank(b) || (a.r && b.r ? a.r.n - b.r.n : 0));
  }

  run() {
    const q = this.input.value.trim();
    if (!q) { this.detail.hidden = true; this.list.innerHTML = ''; this.cur = null; return; }
    if (!this.ready) {
      this.list.innerHTML = '<p class="fine">Die Eröffnungssammlung wird geladen …</p>';
      this.load().then((ok) => { if (ok) this.run(); else this.list.innerHTML = '<p class="feedback no">Die Eröffnungssammlung konnte nicht geladen werden. Prüfe die Verbindung und versuche es erneut.</p>'; });
      return;
    }
    const toks = moveTokens(q);
    if (toks) this.showMoves(playTokens(toks)); else this.showNames(q);
  }

  // ---------- Suche nach Name oder ECO-Code ----------
  showNames(q) {
    this.detail.hidden = true; this.cur = null;
    const raw = q.split(/\s+/);
    const ecos = raw.filter((x) => ECO_RE.test(x)).map((x) => x.toUpperCase());
    const words = norm(raw.filter((x) => !ECO_RE.test(x)).join(' ')).split(' ').filter(Boolean);
    if (!ecos.length && !words.length) { this.list.innerHTML = ''; return; }
    const ecoIn = (range, code) => { const [a, b = a] = String(range).split('–'); return code >= a && code <= b; };
    const comp = (this.openings.index || []).filter((o) => {
      const t = `${norm(o.title + ' ' + o.sub)} ${normAe(o.title + ' ' + o.sub)}`;
      return words.every((w) => t.includes(w)) && ecos.every((c) => ecoIn(o.eco, c));
    });
    const hits = this.rows.filter((r) => words.every((w) => r.t.includes(w)) && ecos.every((c) => r.eco === c))
      .sort((a, b) => a.n - b.n || this.name(a).localeCompare(this.name(b), 'de'));
    const compHtml = comp.length ? `<p class="kicker">In Block D</p><ul class="lesson-list">${comp.map((o) => `<li><button type="button" class="lesson-link" data-q-open="${o.id}">
      <span>${esc(o.title)}<small class="op-sub">${esc(o.sub)}</small></span><span class="chip">${esc(o.eco)}</span></button></li>`).join('')}</ul>` : '';
    const rowsHtml = hits.slice(0, MAX).map((r) => this.rowHtml(r)).join('');
    this.list.innerHTML = compHtml + (hits.length ? `<p class="kicker">In der Sammlung D050 · ${hits.length} ${hits.length === 1 ? 'Treffer' : 'Treffer'}</p><ul class="lesson-list">${rowsHtml}</ul>
      ${hits.length > MAX ? `<p class="fine">… und ${hits.length - MAX} weitere. Grenze die Suche ein, etwa mit einem zweiten Wort, einem ECO-Code oder den ersten Zügen.</p>` : ''}
      ${hits.some((r) => !r.de) ? '<p class="fine">Namen ohne deutsche Übertragung stehen so in der Sammlung (englisch).</p>' : ''}` : '')
      || '<p class="fine">Keine Eröffnung gefunden. Versuche einen anderen Namen (deutsch oder englisch), einen ECO-Code wie „C42“ oder eine Zugfolge.</p>';
  }
  rowHtml(r) {
    return `<li><button type="button" class="lesson-link q-row" data-q-moves="${esc(r.san)}"><span>${esc(this.name(r))}${r.de ? `<small class="op-sub">${esc(r.en)}</small>` : ''}<small class="op-sub q-moves">${esc(seqText(r.san.split(' ')))}</small></span><span class="chip">${esc(r.eco)}</span></button></li>`;
  }

  // ---------- Suche nach Zugfolge ----------
  showMoves(P) {
    this.list.innerHTML = '';
    const { sans, fens, lasts, error } = P; const n = sans.length;
    const hs = fens.map((f) => posHash(f));
    let named = null; let namedAt = 0;
    for (let i = n; i >= 1; i--) { const r = this.byHash.get(hs[i]); if (r) { named = r; namedAt = i; break; } }
    const leftAt = hs.findIndex((h, i) => i > 0 && !this.known.has(h));
    // Stellungen aus Block D: zuerst die Endstellung, sonst die späteste Stellung der Zugfolge
    let compAt = -1;
    for (let i = n; i >= 1; i--) if (this.comp[hs[i]]) { compAt = i; break; }
    const compIds = compAt > 0 ? this.comp[hs[compAt]].map((x) => this.ids[x]) : [];
    // Fortsetzungen, die in der Sammlung stehen
    const c = new Chess(fens[n]); const conts = error ? [] : this.continuations(fens[n]);
    this.cur = { sans, hash: hs[n], name: named && namedAt === n ? this.name(named) : null };
    this.board.setOrientation('w');
    this.board.setPosition(fens[n], { animate: false });
    this.board.setHighlights({ last: lasts[n] });
    this.board.setArrows([]);
    this.board.setInteractive(false);
    this.detail.hidden = false;
    const title = (r) => `<span class="chip">${esc(r.eco)}</span> ${esc(this.name(r))}${r.de ? '' : ' <small class="fine">(Name der Sammlung)</small>'}`;
    let nameHtml;
    if (!n) nameHtml = '<p class="op-name">Grundstellung</p>';
    else if (named && namedAt === n) nameHtml = `<p class="op-name">${title(named)}</p>`;
    else if (named) nameHtml = `<p class="op-name">${title(named)}</p><p class="fine">So heißt die Stellung nach ${esc(label(namedAt, sans[namedAt - 1]))}; für die Stellung danach führt die Sammlung keinen eigenen Namen.</p>`;
    else nameHtml = '<p class="op-name">Keine benannte Eröffnungsstellung</p>';
    const known = !n ? '' : leftAt === -1
      ? '<p class="fine">Alle Züge stehen in den Zugfolgen der Sammlung.</p>'
      : `<p class="fine">Mit ${esc(label(leftAt, sans[leftAt - 1]))} verlässt die Zugfolge die Sammlung. Das heißt nicht, dass der Zug schlecht ist – die Sammlung benennt nur bekannte Eröffnungsstellungen.</p>`;
    let compHtml = '';
    if (compIds.length) {
      const items = compIds.map((id) => { const o = (this.openings.index || []).find((x) => x.id === id); return o ? `<button class="btn" type="button" data-q-open="${id}" data-q-hash="${hs[compAt]}">${esc(o.title)}: Zugbaum ansehen</button>` : ''; }).join('');
      compHtml = `<div class="op-playbox"><p><b>${compAt === n ? 'Diese Stellung steht in Block D.' : `Block D behandelt die Zugfolge bis ${esc(label(compAt, sans[compAt - 1]))}.`}</b></p><div class="q-actions">${items}</div></div>`;
    }
    const play = n && !c.isGameOver() ? `<div class="q-actions"><button class="btn primary" type="button" data-q-play="w">Ab hier mit Weiß spielen</button><button class="btn primary" type="button" data-q-play="b">Ab hier mit Schwarz spielen</button></div>` : '';
    const contHtml = conts.length ? `<p class="kicker">Fortsetzungen in der Sammlung</p><ul class="lesson-list">${conts.slice(0, 12).map((x) => `<li><button type="button" class="lesson-link" data-q-add="${esc(x.san)}"><span>${esc(label(n + 1, x.san))}${x.r && this.shortName(x.r, named) ? `<small class="op-sub">${esc(this.shortName(x.r, named))}</small>` : ''}</span>${x.comp ? '<span class="chip okc">Block D</span>' : x.r ? `<span class="chip">${esc(x.r.eco)}</span>` : ''}</button></li>`).join('')}</ul>${conts.length > 12 ? `<p class="fine">… und ${conts.length - 12} weitere.</p>` : ''}` : '';
    this.info.innerHTML = `${error ? `<p class="feedback no" role="status">${esc(error)}${n ? ' Gezeigt wird die Stellung davor.' : ''}</p>` : ''}
      ${n ? `<p class="q-seq">${esc(seqText(sans))}</p>` : ''}${nameHtml}${known}${compHtml}${play}${contHtml}`;
  }

  async click(e) {
    const mv = e.target.closest('[data-q-moves]');
    if (mv) { this.input.value = seqText(mv.dataset.qMoves.split(' ')); this.run(); this.detail.scrollIntoView?.({ block: 'nearest' }); return; }
    const add = e.target.closest('[data-q-add]');
    if (add && this.cur) { this.input.value = seqText([...this.cur.sans, add.dataset.qAdd]); this.run(); return; }
    const op = e.target.closest('[data-q-open]');
    if (op) {
      const id = op.dataset.qOpen; const h = op.dataset.qHash;
      let key = null;
      if (h) {
        try {
          const O = await this.openings.ensure(id);
          const ks = Object.keys(O.nodes).filter((k) => k && posHash(O.nodes[k].fen) === h).sort((a, b) => O.nodes[a].ply - O.nodes[b].ply);
          key = ks[0] ?? null;
        } catch (err) { console.error(err); }
      }
      this.openings.open(id, key != null ? 'baum' : 'ueberblick', key);
      return;
    }
    const pl = e.target.closest('[data-q-play]');
    if (pl && this.cur) {
      const nm = this.cur.name ? ` (${this.cur.name})` : '';
      this.startGame({ color: pl.dataset.qPlay, moves: this.cur.sans, task: `Partie ab ${seqText(this.cur.sans)}${nm}: Spiele nach den Eröffnungsgrundsätzen weiter – Entwicklung, Zentrum, Königssicherheit.` });
    }
  }

  // ---------- Theorieabgleich mit der Sammlung (F294) ----------
  // game.moves: Züge in SAN ab der Grundstellung; game.color: Farbe des Nutzers.
  theoryHtml(game) {
    if (!this.ready) { this.load(); return '<p class="fine">Der Abgleich mit der Eröffnungssammlung wird geladen …</p>'; }
    const c = new Chess(); const hs = []; const fens = [c.fen()];
    for (const san of game.moves) { try { c.move(san); } catch (_) { break; } hs.push(posHash(c.fen())); fens.push(c.fen()); }
    if (!hs.length) return '';
    let named = null; let namedAt = 0;
    for (let i = hs.length; i >= 1; i--) { const r = this.byHash.get(hs[i - 1]); if (r) { named = r; namedAt = i; break; } }
    const left = hs.findIndex((h) => !this.known.has(h)) + 1; // Halbzug, mit dem die Partie die Sammlung verließ; 0 = nie
    const out = [];
    if (named) out.push(`Eröffnung laut Sammlung: <b>${esc(named.eco)} ${esc(this.name(named))}</b> – so heißt die Stellung nach ${esc(label(namedAt, game.moves[namedAt - 1]))}.`);
    if (!left) out.push(`Alle ${hs.length} Halbzüge der Partie stehen in den Zugfolgen der Sammlung.`);
    else {
      const mover = left % 2 ? 'w' : 'b';
      const who = mover === game.color ? 'hast du' : 'hat der Computer';
      const known = this.continuations(fens[left - 1]);
      let base = null; for (let i = left - 1; i >= 1 && !base; i--) base = this.byHash.get(hs[i - 1]) || null;
      const altTxt = known.length ? ` Die Sammlung führt dort ${known.slice(0, 4).map((x) => `${esc(label(left, x.san))}${x.r && x.r !== base && this.shortName(x.r, base) ? ` (${esc(this.shortName(x.r, base))})` : ''}`).join(', ')}${known.length > 4 ? ' und weitere' : ''}.` : '';
      out.push(`Mit <b>${esc(label(left, game.moves[left - 1]))}</b> ${who} die bekannten Zugfolgen der Sammlung verlassen.${altTxt}`);
    }
    return `<p class="an-theory">${out.join(' ')}</p><p class="fine">Abgleich mit der Sammlung D050 (lichess-org/chess-openings, CC0). Sie benennt rund 3 900 Eröffnungsstellungen, ist aber kein vollständiges Theoriebuch: Ein Zug außerhalb der Sammlung ist nicht automatisch ein Fehler.</p>`;
  }
}
