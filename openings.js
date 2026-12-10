// LensoSchach – Eröffnungen (Block D, Abschnitt 5.3)
// Überblick je Eröffnung, Zugbaum mit Kommentar an jeder Abzweigung (F291), Repertoire mit Training in
// wachsenden Abständen (F292), Partie ab einer Stellung mit Planauftrag (F293), Theorieabgleich nach der Partie (F294).
// Daten: openings/*.json, erzeugt von scripts/build_openings.mjs (Namen und ECO-Codes aus D050, Prüfung T9).
import { Chess } from './lib/chess.js';
import { germanSan } from './board.js';
import { celebrate } from './reward.js';
import { play, playMove } from './sound.js';
import { fmtEval, evalWords } from './analysis.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s) => document.querySelector(s);
const REP_KEY = 'lenso.rep';
const DAY = 864e5;
const INTERVALS = [1, 3, 7, 14, 30]; // Tage, wie bei „Meine Fehler wiederholen“
const LINES_PER_SESSION = 5;
const START_BOARD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
export const STATUS = { haupt: 'Hauptrepertoire', probe: 'Zum Ausprobieren' };
// Gruppen der Liste in Block D: Startrepertoire, dann das Kompendium (F290) nach erstem Zug
const GROUPS = { start: 'Startrepertoire', e4e5: 'Kompendium: 1. e4 e5', e4: 'Kompendium: 1. e4, andere Antworten', d4: 'Kompendium: 1. d4', flank: 'Kompendium: Flankeneröffnungen' };

const turnOf = (n) => n.fen.split(' ')[1];
// „5. Lg5“ bzw. „5… Le7“
export const moveLabel = (n) => `${Math.ceil(n.ply / 2)}${n.ply % 2 ? '.' : '…'} ${germanSan(n.san)}`;
const kingCheck = (fen) => { const c = new Chess(fen); return c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() })[0] : null; };

export class Openings {
  constructor({ store, newBoard, rewards, settings, startGame, openLesson, onLeave, lessonTitle }) {
    Object.assign(this, { store, rewards, settings, startGame, openLesson, onLeave, lessonTitle });
    this.rep = Object.assign({ status: {}, cards: {} }, store.get(REP_KEY, {}));
    this.data = {};
    this.board = newBoard($('#op-board'), {
      legalMoves: (sq) => (this.fen ? new Chess(this.fen).moves({ square: sq, verbose: true }).map((m) => ({ to: m.to, promotion: m.promotion })) : []),
      canPick: (sq, code) => this.canPick(code),
      onMove: (from, to, promotion) => this.boardMove(from, to, promotion),
    });
    this.bind();
  }

  save() { this.store.set(REP_KEY, this.rep); }

  async load() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      this.index = await (await fetch('openings/index.json')).json();
      // Startrepertoire und alles, was im Repertoire steht, sofort laden; das übrige Kompendium erst beim Öffnen
      for (const o of this.needed()) await this.ensure(o.id);
      return true;
    })().catch((e) => { console.error(e); this.loading = null; return false; });
    return this.loading;
  }
  needed() { return (this.index || []).filter((o) => (o.group || 'start') === 'start' || this.status(o.id)); }
  async ensure(id) {
    if (!this.data[id]) this.data[id] = await (await fetch(`openings/${id}.json`)).json();
    return this.data[id];
  }
  ready() { return !!this.index && this.needed().every((o) => this.data[o.id]); }

  // ---------- Hilfen zum Baum ----------
  path(O, key) { const out = []; let k = key; while (k) { out.unshift(k); k = O.nodes[k].parent; } return out; }
  leaves(O) {
    const out = []; const walk = (k) => { const n = O.nodes[k]; if (!n.children.length) out.push(k); else n.children.forEach(walk); };
    walk(''); return out;
  }
  // Stellungen, in denen der Nutzer am Zug ist; der einzige Folgezug ist sein Repertoirezug
  decisions(O) { return Object.keys(O.nodes).filter((k) => O.nodes[k].children.length && turnOf(O.nodes[k]) === O.color); }
  homeKey(O) { let k = ''; while (O.nodes[k].children.length === 1) k = O.nodes[k].children[0]; return k; }
  sans(O, key) { return this.path(O, key).map((k) => O.nodes[k].san); }
  // Plan zur Stellung: der Plan am Ende der Hauptfortsetzung
  planFor(O, key) {
    let k = key; while (O.nodes[k].children.length) k = O.nodes[k].children[0];
    return { plan: O.nodes[k].plan, name: O.nodes[k].name, leaf: k };
  }
  cards(id) { return this.rep.cards[id] || (this.rep.cards[id] = {}); }
  stats(id) {
    const O = this.data[id]; const C = this.cards(id); const now = Date.now();
    const dec = this.decisions(O);
    const learned = dec.filter((k) => C[k]).length;
    const due = dec.filter((k) => C[k] && C[k].due <= now).length;
    const sure = dec.filter((k) => C[k] && C[k].s >= 3).length;
    const next = dec.filter((k) => C[k] && C[k].due > now).reduce((a, k) => Math.min(a, C[k].due), Infinity);
    return { total: dec.length, learned, fresh: dec.length - learned, due, sure, next };
  }
  status(id) { return this.rep.status[id] || null; }
  setStatus(id, s) {
    if (s) this.rep.status[id] = s; else delete this.rep.status[id];
    this.save(); // der Lernstand (cards) bleibt auch beim Wechsel erhalten
  }
  mainIds() { return (this.index || []).map((o) => o.id).filter((id) => this.status(id) === 'haupt'); }
  dueSummary() {
    const ids = this.mainIds(); let due = 0; let fresh = 0;
    for (const id of ids) { const s = this.stats(id); due += s.due; fresh += s.fresh; }
    return { ids, due, fresh };
  }

  // ---------- Liste in Block D (Lernübersicht) ----------
  listItems(locked) {
    if (!this.index) return '<li><p class="fine">Eröffnungen werden geladen …</p></li>';
    const group = { w: 'Mit Weiß', b: 'Mit Schwarz' };
    let prev = null;
    return this.index.map((o) => {
      const g = o.group || 'start';
      const sep = g !== prev ? `<li class="stage-sep" aria-hidden="true">${esc(GROUPS[g] || g)}</li>` : ''; prev = g;
      const st = this.status(o.id);
      const tag = locked ? '<span class="lock" aria-hidden="true">🔒</span>' : st ? `<span class="chip ${st === 'haupt' ? 'okc' : ''}">${esc(STATUS[st])}</span>` : '';
      return `${sep}<li><button type="button" class="lesson-link${locked ? ' locked' : ''}" data-opening="${o.id}"${locked ? ' data-locked="Wird frei, sobald Block A geschafft ist – bestanden oder im Diagnosetest als sicher erkannt."' : ''}>
        <span>${esc(o.title)}<small class="op-sub">${esc(group[o.color])} · ${esc(o.sub.replace(/^mit (Weiß|Schwarz):? ?/, ''))}</small>${locked ? '<small class="sr-only"> – noch gesperrt</small>' : ''}</span>${tag}</button></li>`;
    }).join('');
  }

  // ---------- Ansicht einer Eröffnung ----------
  bind() {
    $('#close-opening').onclick = () => this.leave();
    $('#op-tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b) this.showTab(b.dataset.tab); });
    $('#op-body').addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]'); if (go) { this.goNode(go.dataset.go); return; }
      const l = e.target.closest('[data-lesson]'); if (l) { this.stopDrill(); this.openLesson(l.dataset.lesson); return; }
      const st = e.target.closest('[data-status]'); if (st) { this.setStatus(this.O.id, st.dataset.status || null); if (this.tab === 'training') this.showTab('training'); else this.renderOverviewTab(); return; }
      const tr = e.target.closest('[data-trap]'); if (tr) { this.showTrap(Number(tr.dataset.trap)); return; }
      if (e.target.closest('[data-play]')) { this.playFrom(this.cur); return; }
      if (e.target.closest('[data-drill]')) { this.showTab('training'); return; }
    });
  }

  leave() { this.stopDrill(); const r = this.returnTo; this.returnTo = null; if (r) location.hash = r; else this.onLeave(); }

  async open(id, tab = 'ueberblick', key = null) {
    if (!(await this.load())) return;
    this.stopDrill(); this.returnTo = null;
    try { this.O = await this.ensure(id); } catch (e) { console.error(e); return; }
    if (!this.O) return;
    for (const s of ['#learn-overview', '#lesson', '#diagnose']) $(s).hidden = true;
    $('#opening').hidden = false;
    $('#op-tabs').hidden = false;
    const g = (this.index.find((o) => o.id === id) || {}).group || 'start';
    $('#op-kicker').textContent = `Block D · ${g === 'start' ? 'Startrepertoire' : 'Kompendium'} · ${this.O.color === 'w' ? 'mit Weiß' : 'mit Schwarz'} · ECO ${this.O.eco}`;
    $('#op-title').textContent = this.O.title;
    this.board.setOrientation(this.O.color);
    this.cur = key != null && this.O.nodes[key] ? key : this.homeKey(this.O);
    this.showTab(tab);
    window.scrollTo(0, 0);
  }

  showTab(tab) {
    this.stopDrill();
    this.tab = tab;
    document.querySelectorAll('#op-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    this.board.setArrows([]);
    if (tab === 'ueberblick') this.renderOverviewTab();
    else if (tab === 'baum') this.renderTree();
    else if (tab === 'fallen') this.showTrap(0);
    else this.renderTrainingTab();
  }

  setBoard(fen, { last = null, arrows = [], interactive = false, animate = true } = {}) {
    this.fen = fen;
    this.board.setPosition(fen, { animate });
    this.board.setHighlights({ last, check: kingCheck(fen) });
    this.board.setArrows(arrows);
    this.board.setInteractive(interactive);
  }
  lastOf(n) { return n?.uci ? [n.uci.slice(0, 2), n.uci.slice(2, 4)] : null; }

  renderOverviewTab() {
    const O = this.O; const st = this.status(O.id); const S = this.stats(O.id);
    const home = O.nodes[this.homeKey(O)];
    this.setBoard(home.fen, { last: this.lastOf(home), animate: false });
    const list = (a) => `<ul class="op-list">${a.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    const lessons = O.lessons.filter((id) => this.lessonTitle(id))
      .map((id) => `<button type="button" class="chip motif" data-lesson="${id}">${esc(this.lessonTitle(id))}</button>`).join('');
    const seg = [['haupt', 'Hauptrepertoire'], ['probe', 'Zum Ausprobieren'], ['', 'Nicht im Repertoire']]
      .map(([v, t]) => `<button type="button" role="radio" aria-checked="${(st || '') === v}" data-status="${v}">${t}</button>`).join('');
    const prog = S.learned
      ? `${S.learned} von ${S.total} Repertoirezügen gelernt, ${S.sure} davon sicher${S.due ? ` · <b>${S.due} jetzt fällig</b>` : S.next < Infinity ? ` · nächste Wiederholung am ${new Date(S.next).toLocaleDateString('de-DE')}` : ''}.`
      : `${S.total} Repertoirezüge in ${O.lines} Varianten – noch keiner gelernt.`;
    $('#op-body').innerHTML = `<div class="explain">${O.intro.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
      <h2 class="sub">Grundideen</h2>${list(O.ideas)}
      <h2 class="sub">Typische Pläne</h2>${list(O.plans)}
      ${O.structure ? `<h2 class="sub">Typische Bauernstrukturen</h2>${list(O.structure)}` : ''}
      <div class="proscons"><div><h3>Vorzüge</h3>${list(O.pros)}</div><div><h3>Nachteile</h3>${list(O.cons)}</div></div>
      ${lessons ? `<h2 class="sub">Passende Lektionen</h2><div class="chips">${lessons}</div>` : ''}
      <h2 class="sub">In deinem Repertoire</h2>
      <div class="seg op-status" role="radiogroup" aria-label="Status dieser Eröffnung">${seg}</div>
      <p class="fine">${st === 'haupt' ? 'Das Training fragt die Züge dieser Eröffnung ab; falsch gespielte kommen nach 1, 3, 7, 14 und 30 Tagen wieder.' : st === 'probe' ? 'Zum Ausprobieren: Zugbaum und Partien ab jeder Stellung, aber keine Abfrage im Training.' : 'Lege die Eröffnung als Hauptrepertoire fest, damit das Training ihre Züge abfragt. Dein Lernstand bleibt erhalten, wenn du den Status später änderst.'}</p>
      <p class="op-prog">${prog}</p>
      <div class="actions op-actions"><button class="btn" type="button" data-go="${esc(this.homeKey(O))}">Zugbaum ansehen</button>
      ${st === 'haupt' ? `<button class="btn primary" type="button" data-drill>${S.learned ? 'Repertoire trainieren' : 'Züge lernen'}</button>` : ''}</div>
      <p class="fine">Namen und ECO-Codes: Sammlung lichess-org/chess-openings (CC0), ins Deutsche übertragen. Jede Variante ist mit Stockfish geprüft; die Engine bestätigt, dass die Züge spielbar sind, nicht den neuesten Theoriestand.</p>`;
  }

  // ---------- Zugbaum (F291) ----------
  goNode(key) {
    if (this.tab !== 'baum') { this.tab = 'baum'; document.querySelectorAll('#op-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === 'baum'))); }
    this.cur = key; this.renderTree();
  }
  renderTree(note = '') {
    const O = this.O; const key = this.cur; const n = O.nodes[key];
    const kids = n.children.map((k) => O.nodes[k]);
    this.setBoard(n.fen, { last: this.lastOf(n), arrows: kids.map((c) => [c.uci.slice(0, 2), c.uci.slice(2, 4)]), interactive: kids.length > 0 });
    const crumbs = this.path(O, key).map((k) => `<button type="button" class="mv${k === key ? ' cur' : ''}" data-go="${esc(k)}">${esc(moveLabel(O.nodes[k]))}</button>`).join(' ');
    const userTurn = turnOf(n) === O.color;
    const kidBtns = kids.map((c, i) => {
      const nm = c.name && c.name !== n.name ? ` <small>${esc(c.name)}</small>` : '';
      const tag = userTurn ? 'dein Repertoirezug' : i === 0 ? 'Hauptvariante' : 'Nebenvariante';
      return `<li><button type="button" class="lesson-link" data-go="${esc(n.children[i])}"><span>${esc(moveLabel(c))}${nm}</span><span class="chip${userTurn ? ' okc' : ''}">${tag}</span></button></li>`;
    }).join('');
    const P = this.planFor(O, key);
    const allLeaves = this.leaves(O);
    const leafList = allLeaves.map((k) => {
      const L = O.nodes[k]; const p = this.path(O, k);
      // erster Zug, in dem die Variante von der Hauptvariante abweicht
      let dev = p.find((x) => { const par = O.nodes[O.nodes[x].parent]; return par.children.length > 1 && par.children[0] !== x; });
      return `<li><button type="button" class="linklike" data-go="${esc(k)}">${esc(L.name || O.title)}</button>${dev ? ` – ab ${esc(moveLabel(O.nodes[dev]))}` : ' – Hauptvariante'}${L.trap ? ' <span class="chip warn">Fehler des Gegners</span>' : ''}</li>`;
    }).join('');
    $('#op-body').innerHTML = `<div class="op-path" aria-label="Zugfolge"><button type="button" class="mv${key === '' ? ' cur' : ''}" data-go="">Start</button> ${crumbs}</div>
      ${n.name ? `<p class="op-name"><span class="chip">${esc(n.eco)}</span> ${esc(n.name)}</p>` : ''}
      <p class="comment">${key === '' ? esc(O.intro[0]) : `<strong>${esc(moveLabel(n))}</strong>${n.comment ? ' – ' + esc(n.comment) : ''}`}</p>
      ${note ? `<p class="feedback no" role="status">${esc(note)}</p>` : ''}
      ${kids.length > 1 ? `<div class="op-branch"><p class="kicker">Abzweigung</p><p>${esc(n.branch)}</p></div>` : ''}
      ${n.end ? `<div class="op-end"><p class="kicker">Ende der Variante</p><p>${esc(n.end)}</p><p class="fine">Stockfish (Tiefe 18): ${fmtEval(n.eval)} – ${esc(evalWords(n.eval))}.</p></div>` : ''}
      ${kids.length ? `<p class="kicker">${userTurn ? 'Dein Zug im Repertoire' : kids.length > 1 ? 'Mögliche Antworten des Gegners' : 'Fortsetzung'}</p><ul class="lesson-list">${kidBtns}</ul>
        <p class="fine">Du kannst die Züge auch auf dem Brett ausführen.</p>` : ''}
      <div class="step-nav"><button class="btn" type="button" data-go="" aria-label="Zum Anfang">«</button>
        <button class="btn" type="button" ${key ? `data-go="${esc(n.parent)}"` : 'disabled'} aria-label="Einen Zug zurück">‹</button>
        <button class="btn" type="button" ${kids.length ? `data-go="${esc(n.children[0])}"` : 'disabled'} aria-label="Hauptfortsetzung">›</button></div>
      <div class="op-playbox"><p><b>Auftrag ab hier:</b> ${esc(P.plan)}</p>
        <button class="btn primary" type="button" data-play>Ab hier gegen den Computer spielen</button></div>
      <details class="op-lines"><summary>Alle Varianten (${allLeaves.length})</summary><ol>${leafList}</ol></details>`;
  }

  canPick(code) {
    if (this.drill) return this.drill.waiting && code[0] === this.drill.O.color;
    if (this.tab !== 'baum' || !this.fen) return false;
    return code[0] === this.fen.split(' ')[1] && this.O.nodes[this.cur].children.length > 0;
  }
  boardMove(from, to, promotion) {
    if (this.drill) return this.drillMove(from, to, promotion);
    const O = this.O; const n = O.nodes[this.cur];
    const uci = from + to + (promotion || '');
    const k = n.children.find((c) => O.nodes[c].uci === uci);
    if (!k) {
      let san = ''; try { san = germanSan(new Chess(n.fen).move({ from, to, promotion }).san); } catch (_) { /* illegal */ }
      this.renderTree(`${san || 'Dieser Zug'} ist nicht im Zugbaum. Wähle eine der angezeigten Fortsetzungen.`);
      return false;
    }
    playMove(O.nodes[k].san);
    this.cur = k; this.renderTree();
    return true;
  }

  // ---------- Partie ab dieser Stellung (F293) ----------
  playFrom(key) {
    const O = this.O; const P = this.planFor(O, key);
    const n = O.nodes[key];
    this.startGame({ color: O.color, moves: this.sans(O, key), task: `${P.plan}${n.name ? ` (${n.name})` : ''}` });
  }

  // ---------- Fallen ----------
  showTrap(i) {
    const O = this.O; const T = O.traps[i];
    if (!T) { $('#op-body').innerHTML = '<p class="empty">Für diese Eröffnung sind keine Fallen hinterlegt.</p>'; return; }
    const sans = []; const c = new Chess(); const fens = [c.fen()]; const lasts = [null];
    for (const u of T.uci) { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); sans.push(m); fens.push(c.fen()); lasts.push([m.from, m.to]); }
    let k = T.from;
    const label = (j) => moveLabel({ ply: j + 1, san: sans[j].san });
    const render = () => {
      this.setBoard(fens[k], { last: lasts[k] });
      $('#op-body').innerHTML = `<div class="chips">${O.traps.map((t, j) => `<button type="button" class="chip motif${j === i ? ' on' : ''}" data-trap="${j}" aria-pressed="${j === i}">${esc(t.title)}</button>`).join('')}</div>
        <p class="comment">${esc(T.text)}</p>
        <p class="op-moves">${sans.map((m, j) => `<span class="${j < k ? 'done' : ''}${j === k - 1 ? ' cur' : ''}">${esc(label(j))}</span>`).join(' ')}</p>
        <div class="step-nav"><button class="btn" type="button" id="tr-prev" aria-label="Zurück">‹</button>
        <button class="btn" type="button" id="tr-next" aria-label="Weiter">›</button>
        <span class="count-txt">Zug ${k} von ${sans.length}</span></div>
        <p class="fine">Die Bewertung am Ende ist mit Stockfish geprüft.</p>`;
      $('#tr-prev').disabled = k <= T.from; $('#tr-next').disabled = k >= sans.length;
      $('#tr-prev').onclick = () => { k--; render(); };
      $('#tr-next').onclick = () => { k++; render(); playMove(sans[k - 1]); };
    };
    render();
  }

  // ---------- Repertoire-Training (F292) ----------
  renderTrainingTab() {
    const O = this.O; const st = this.status(O.id);
    if (st !== 'haupt') {
      const home = O.nodes[this.homeKey(O)];
      this.setBoard(home.fen, { last: this.lastOf(home), animate: false });
      $('#op-body').innerHTML = `<p class="prompt">Abgefragt werden nur Eröffnungen im Hauptrepertoire.</p>
        <p>${st === 'probe' ? 'Diese Eröffnung steht auf „Zum Ausprobieren“.' : 'Diese Eröffnung ist noch nicht in deinem Repertoire.'} Lege sie als Hauptrepertoire fest, um ihre Züge zu lernen und zu wiederholen.</p>
        <div class="actions"><button class="btn primary" type="button" data-status="haupt">Ins Hauptrepertoire aufnehmen</button></div>`;
      return;
    }
    this.startDrill([O.id]);
  }

  // Für die Übersicht in „Üben“: Training über alle Eröffnungen im Hauptrepertoire
  async startGlobalDrill() {
    if (!(await this.load())) return;
    const ids = this.mainIds(); if (!ids.length) return;
    this.returnTo = 'ueben';
    for (const s of ['#learn-overview', '#lesson', '#diagnose']) $(s).hidden = true;
    $('#opening').hidden = false; $('#op-tabs').hidden = true;
    $('#op-kicker').textContent = 'Üben · Repertoire-Training';
    $('#op-title').textContent = ids.length > 1 ? 'Dein Hauptrepertoire' : this.data[ids[0]].title;
    this.O = this.data[ids[0]];
    this.startDrill(ids);
    window.scrollTo(0, 0);
  }

  // Linien mit fälligen oder neuen Repertoirezügen; zuerst solche mit Wiederholungen, sonst in Baumreihenfolge
  candidates(ids, skip = new Set()) {
    const now = Date.now(); const out = [];
    for (const id of ids) {
      const O = this.data[id]; const C = this.cards(id);
      for (const leaf of this.leaves(O)) {
        if (skip.has(id + '|' + leaf)) continue;
        const keys = this.path(O, leaf);
        const dec = ['', ...keys].filter((k) => O.nodes[k].children.length && turnOf(O.nodes[k]) === O.color);
        const due = dec.filter((k) => C[k] && C[k].due <= now).length; const fresh = dec.filter((k) => !C[k]).length;
        if (due || fresh) out.push({ id, leaf, keys, due, fresh });
      }
    }
    return out.sort((a, b) => (b.due > 0) - (a.due > 0));
  }

  startDrill(ids) {
    this.stopDrill();
    this.drill = { ids, done: new Set(), n: 0, asked: 0, first: 0, learnedNew: 0, active: true };
    this.nextLine();
  }
  stopDrill() { if (this.drill) { this.drill.active = false; clearTimeout(this.drill.timer); } this.drill = null; }

  drillPanel(head) {
    $('#op-body').innerHTML = `<p class="kicker" id="dr-kicker">${head}</p>
      <p class="op-name" id="dr-name"></p>
      <p class="prompt" id="dr-prompt"></p>
      <p class="feedback" id="dr-fb" aria-live="polite"></p>
      <div class="actions"><button class="btn" type="button" id="dr-show">Zug zeigen</button>
      <button class="btn primary" type="button" id="dr-next" disabled>Nächste Linie</button></div>
      <p class="fine" id="dr-note"></p>`;
    $('#dr-show').onclick = () => this.drillShow();
    $('#dr-next').onclick = () => this.nextLine();
  }

  nextLine() {
    const D = this.drill; if (!D) return;
    const c = D.n < LINES_PER_SESSION ? this.candidates(D.ids, D.done)[0] : null;
    if (!c) { this.drillSummary(); return; }
    D.done.add(c.id + '|' + c.leaf);
    D.n++;
    const O = this.O = this.data[c.id];
    D.O = O; D.line = c; D.k = 0; D.errors = 0; D.errHere = 0; D.waiting = false;
    this.board.setOrientation(O.color);
    this.drillPanel(`Repertoire-Training · Linie ${D.n} von höchstens ${LINES_PER_SESSION}${D.ids.length > 1 ? ' · ' + esc(O.title) : ''}`);
    const leaf = O.nodes[c.leaf];
    $('#dr-name').textContent = leaf.name || O.title;
    $('#dr-note').textContent = c.fresh && !c.due ? `Neue Linie: ${c.fresh} Züge zum Lernen. Neue Züge zeigt ein Pfeil – führe sie aus.` : `${c.due} Wiederholung${c.due === 1 ? '' : 'en'} fällig${c.fresh ? `, ${c.fresh} neue Züge` : ''}.`;
    this.setBoard(new Chess().fen(), { animate: false });
    this.drillStep();
  }

  drillStep() {
    const D = this.drill; if (!D || !D.active) return;
    const O = D.O; const keys = D.line.keys;
    if (D.k >= keys.length) { this.lineDone(); return; }
    const node = O.nodes[keys[D.k]]; const parentKey = node.parent; const parent = O.nodes[parentKey];
    if (turnOf(parent) !== O.color) {
      // Zug des Gegners: kurz warten, dann ausführen
      D.waiting = false; this.board.setInteractive(false);
      D.timer = setTimeout(() => {
        if (this.drill !== D || !D.active) return;
        this.setBoard(node.fen, { last: this.lastOf(node) }); playMove(node.san);
        D.k++; this.drillStep();
      }, D.k === 0 ? 350 : 550);
      return;
    }
    const C = this.cards(O.id); const card = C[parentKey];
    D.mode = !card ? 'learn' : card.due <= Date.now() ? 'review' : 'repeat';
    D.errHere = 0; D.waiting = true; D.node = node; D.parentKey = parentKey;
    const label = moveLabel(node);
    if (D.mode === 'learn') {
      this.setBoard(parent.fen, { last: this.lastOf(parent), arrows: [[node.uci.slice(0, 2), node.uci.slice(2, 4)]], interactive: true, animate: false });
      $('#dr-prompt').innerHTML = `Neu: Spiele <b>${esc(label)}</b>.`;
      $('#dr-fb').className = 'feedback hint'; $('#dr-fb').textContent = node.comment || '';
    } else {
      this.setBoard(parent.fen, { last: this.lastOf(parent), interactive: true, animate: false });
      $('#dr-prompt').textContent = `${O.color === 'w' ? 'Weiß' : 'Schwarz'} am Zug: Welcher Zug steht in deinem Repertoire?`;
      $('#dr-fb').className = 'feedback'; $('#dr-fb').textContent = D.mode === 'review' ? 'Wiederholung fällig.' : '';
    }
    $('#dr-show').disabled = D.mode === 'learn';
  }

  drillMove(from, to, promotion) {
    const D = this.drill; if (!D || !D.waiting) return false;
    const node = D.node; const uci = from + to + (promotion || '');
    if (uci !== node.uci && uci !== node.uci.slice(0, 4)) {
      D.errHere++; D.errors++;
      let san = ''; try { san = germanSan(new Chess(this.fen).move({ from, to, promotion }).san); } catch (_) { /* illegal */ }
      $('#dr-fb').className = 'feedback no';
      $('#dr-fb').textContent = `${san || 'Dieser Zug'} steht nicht in deinem Repertoire. Gesucht ist ${moveLabel(node)} – der Pfeil zeigt ihn.`;
      this.board.setArrows([[node.uci.slice(0, 2), node.uci.slice(2, 4)]]);
      play('warn');
      return false;
    }
    D.waiting = false;
    this.schedule(D);
    this.setBoard(node.fen, { last: this.lastOf(node) }); playMove(node.san);
    const ok = D.errHere === 0;
    $('#dr-fb').className = ok ? 'feedback ok' : 'feedback hint';
    $('#dr-fb').textContent = `${ok && D.mode !== 'learn' ? '✓ ' : ''}${moveLabel(node)}${node.comment ? ' – ' + node.comment : ''}`;
    if (ok && D.mode === 'review') setTimeout(() => play('good'), 120);
    D.k++;
    D.timer = setTimeout(() => this.drillStep(), node.comment ? 1100 : 450);
    return true;
  }

  drillShow() {
    const D = this.drill; if (!D || !D.waiting) return;
    D.errHere++; D.errors++;
    this.board.setArrows([[D.node.uci.slice(0, 2), D.node.uci.slice(2, 4)]]);
    $('#dr-fb').className = 'feedback hint';
    $('#dr-fb').textContent = `Im Repertoire steht ${moveLabel(D.node)}. Führe den Zug aus.`;
  }

  // Wiederholungsplan je Repertoirezug: neu gelernt → morgen; richtig → 3, 7, 14, 30 Tage; Fehler → morgen
  schedule(D) {
    const C = this.cards(D.O.id); const k = D.parentKey; const now = Date.now();
    const card = C[k];
    if (D.mode === 'learn') { C[k] = { s: 0, due: now + DAY, seen: now }; D.learnedNew++; }
    else {
      D.asked++;
      if (D.errHere) C[k] = { ...card, s: 0, due: now + DAY, last: now };
      else if (D.mode === 'review') { const s = (card.s || 0) + 1; C[k] = { ...card, s, due: now + INTERVALS[Math.min(s, 4)] * DAY, last: now }; D.first++; }
      else D.first++; // nicht fällig, aber richtig: Plan bleibt
    }
    this.save();
  }

  lineDone() {
    const D = this.drill; const O = D.O; const leaf = O.nodes[D.line.leaf];
    D.waiting = false; this.board.setInteractive(false);
    const rw = this.rewards.task({ solved: true, firstTry: D.errors === 0 });
    celebrate($('#op-board').parentElement, { big: false, enabled: this.settings.effects });
    $('#dr-prompt').textContent = D.errors === 0 ? 'Linie fehlerfrei gespielt!' : `Linie geschafft – ${D.errors} ${D.errors === 1 ? 'Fehler' : 'Fehler'} unterwegs.`;
    $('#dr-fb').className = 'feedback hint';
    $('#dr-fb').textContent = (leaf.end || '') + (rw.extra ? ' ' + rw.extra : '');
    $('#dr-show').disabled = true;
    const more = D.n < LINES_PER_SESSION && this.candidates(D.ids, D.done).length > 0;
    const nx = $('#dr-next'); nx.disabled = false; nx.textContent = more ? 'Nächste Linie' : 'Abschluss';
    nx.focus();
  }

  drillSummary() {
    const D = this.drill; if (!D) return;
    const S = D.ids.map((id) => this.stats(id));
    const due = S.reduce((a, s) => a + s.due, 0); const fresh = S.reduce((a, s) => a + s.fresh, 0);
    const next = S.reduce((a, s) => Math.min(a, s.next), Infinity);
    const title = D.n === 0 ? 'Für heute ist alles wiederholt.' : 'Training abgeschlossen';
    const lines = D.n ? `${D.n} ${D.n === 1 ? 'Linie' : 'Linien'} gespielt · ${D.learnedNew} neue Züge gelernt · ${D.first} von ${D.asked} bekannten Zügen beim ersten Versuch richtig.` : '';
    const rest = due || fresh ? `Noch offen: ${due ? `${due} fällige Wiederholungen` : ''}${due && fresh ? ' und ' : ''}${fresh ? `${fresh} neue Züge` : ''} – eine weitere Runde ist möglich.`
      : next < Infinity ? `Nächste Wiederholung am ${new Date(next).toLocaleDateString('de-DE')}.` : '';
    $('#op-body').innerHTML = `<div class="result-card ${D.n ? 'win' : ''}"><h2>${title}</h2><p>${lines}</p><p>${rest}</p>
      <div class="actions">${due || fresh ? '<button class="btn primary" type="button" id="dr-again">Weitere Runde</button>' : ''}
      <button class="btn" type="button" id="dr-close">Fertig</button></div></div>`;
    const ids = D.ids; this.stopDrill();
    if (lines) setTimeout(() => play('win'), 200);
    if ($('#dr-again')) $('#dr-again').onclick = () => this.startDrill(ids);
    $('#dr-close').onclick = () => ($('#op-tabs').hidden ? this.leave() : this.showTab('ueberblick'));
  }

  // ---------- Theorieabgleich nach der Partie (F294) ----------
  // Vergleicht die Partie mit den Eröffnungen, die der Nutzer für seine Farbe gewählt hat, und mit der Sammlung D050
  // (Name der erreichten Eröffnung, Zug, mit dem eine Seite die bekannten Zugfolgen verließ; opsearch.js).
  theoryHtml(game) {
    if (!game.startFen || !game.startFen.startsWith(START_BOARD) || !Array.isArray(game.moves) || game.moves.length < 2) return '';
    const rep = this.ready() ? this.repTheory(game) : '';
    const col = this.search ? this.search.theoryHtml(game) : '';
    return rep || col ? `<h2 class="sub">Theorieabgleich</h2>${rep}${col}` : '';
  }
  repTheory(game) {
    const mine = this.index.filter((o) => o.color === game.color);
    if (!mine.length) return '';
    const ids = mine.map((o) => o.id).filter((id) => this.status(id));
    if (!ids.length) return `<p class="fine">Wähle in Lernen → Block D eine Eröffnung für ${game.color === 'w' ? 'Weiß' : 'Schwarz'} als Repertoire, dann zeigt dir der Trainer hier auch, wo die Partie davon abwich.</p>`;
    let best = null;
    for (const id of ids) {
      const O = this.data[id]; let key = ''; let d = 0;
      for (const san of game.moves) { const nk = key ? key + ' ' + san : san; if (!O.nodes[nk]) break; key = nk; d++; }
      if (!best || d > best.d) best = { O, key, d };
    }
    const { O, key, d } = best; const n = O.nodes[key];
    const named = (() => { let k = key; while (k && !O.nodes[k].name) k = O.nodes[k].parent; return k ? O.nodes[k] : null; })();
    const nm = named?.name ? ` (${esc(named.eco)} ${esc(named.name)})` : '';
    // Abweichungen von der Hauptvariante innerhalb des Repertoires
    const side = [];
    for (const k of this.path(O, key)) { const par = O.nodes[O.nodes[k].parent]; if (par.children.length > 1 && par.children[0] !== k) side.push(O.nodes[k]); }
    const sideTxt = side.length ? ` Der Gegner wählte dabei ${side.map((x) => esc(moveLabel(x))).join(', ')} statt der Hauptvariante – auch dafür hat dein Repertoire eine Antwort.` : '';
    let msg;
    if (d >= game.moves.length) msg = `Die ganze Partie blieb in deinem Repertoire „${esc(O.title)}“${nm}.`;
    else if (!n.children.length) msg = `Die Partie folgte deinem Repertoire „${esc(O.title)}“ bis zum Ende der Variante${nm}, also bis ${esc(moveLabel(n))}. Ab dort galten die Pläne der Variante.${sideTxt}`;
    else {
      const c = new Chess(n.fen); const mv = c.move(game.moves[d]);
      const played = moveLabel({ ply: d + 1, san: mv.san });
      const youMoved = turnOf(n) === game.color;
      const exp = n.children.map((k) => O.nodes[k]);
      if (d === 0) msg = youMoved ? `Mit ${esc(played)} hast du gleich im ersten Zug dein Repertoire „${esc(O.title)}“ verlassen; dort steht ${esc(moveLabel(exp[0]))}.` : `Mit ${esc(played)} wählte der Computer einen ersten Zug, den dein Repertoire „${esc(O.title)}“ nicht behandelt.`;
      else if (youMoved) msg = `Bis ${esc(moveLabel(O.nodes[key]))} folgte die Partie deinem Repertoire „${esc(O.title)}“${nm}. Dann bist du mit <b>${esc(played)}</b> abgewichen – im Repertoire steht <b>${esc(moveLabel(exp[0]))}</b>${exp[0].comment ? ': ' + esc(exp[0].comment) : '.'}${sideTxt}`;
      else msg = `Bis ${esc(moveLabel(O.nodes[key]))} folgte die Partie deinem Repertoire „${esc(O.title)}“${nm}. Dann verließ der Computer mit <b>${esc(played)}</b> die Theorie deines Repertoires; es behandelt hier ${exp.map((x) => esc(moveLabel(x))).join(', ')}.${sideTxt} Gegen unbekannte Züge helfen die Eröffnungsgrundsätze oben.`;
    }
    return `<p class="an-theory">${msg}</p><p class="fine">Abgleich mit deinem Repertoire aus Block D (${ids.map((id) => esc(this.data[id].title)).join(', ')}).</p>`;
  }
}
