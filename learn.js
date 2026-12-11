// LensoSchach – Lernmodul (Abschnitt 5): Lektionen, Diagnosetest, Taktik nach Themen
import { Chess } from './lib/chess.js';
import { germanSan } from './board.js';
import { TaskRunner, THEME_DE, puzzleTask } from './tasks.js';
import { celebrate, starsSvg } from './reward.js';
import { MOTIFS } from './motifs.js';
import { ENDGAMES } from './endgames.js';
import { play, playMove } from './sound.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s) => document.querySelector(s);
const kingCheck = (fen) => { const c = new Chess(fen); return c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() })[0] : null; };

const BLOCKS = [
  ['A', 'Fundament', 'Kontrollblick, Grundtaktik, Mattbilder, Eröffnungsgrundsätze, Bauernendspiele', 'entfällt – Block A frischt auf', 12],
  ['B', 'Taktik', 'Ablenkung, Hinlenkung, Überlastung, Grundreihenmatt, Zwischenzug, Matt in zwei und drei Zügen', 'Räumung, Verstellung, Röntgenangriff, stille Züge, typische Opfer, Desperado und Pattfalle, Visualisierung', 15],
  ['C', 'Strategie', 'Figurenaktivität, Läufer, offene Linien, Vorposten, Bauernschwächen, Königssicherheit', 'Ungleichgewichte, Bauernstrukturen wie Karlsbad und Igel, Prophylaxe, Blockade', 17],
  ['D', 'Eröffnungen', 'Startrepertoire: Damengambit, 1. … e5, abgelehntes Damengambit', 'Kompendium mit 29 Eröffnungen und Eröffnungssuche', 0],
  ['E', 'Endspiel', 'Lucena, Philidor, aktiver Turm, Turm hinter dem Freibauern, Bauernmehrheit', 'Vančura-Stellung, kurze und lange Seite, Dame gegen Bauer, Zugzwang und Dreiecksmanöver, Springer gegen Läufer, Festungen', 11],
  ['F', 'Anwendung', 'Themenpartien, Analyse eigener Partien', 'Kommentierte Meisterpartien: Morphy, Fischer, Nimzowitsch; Saavedra-Studie', 8],
];
const PASS = 0.8;

export class Learn {
  constructor({ store, newBoard, rewards, getEngine, startGame, settings, currentLevel }) {
    Object.assign(this, { store, rewards, getEngine, startGame, settings, currentLevel });
    this.progress = Object.assign({ lessons: {}, diagnosis: null, train: {} }, store.get('lenso.progress', {}));
    this.lessonBoard = newBoard($('#lesson-board'), {});
    this.diagBoard = newBoard($('#diag-board'), {});
    this.trainBoard = newBoard($('#train-board'), {});
    const praise = (ft) => rewards.praise(ft);
    this.lessonRunner = new TaskRunner({ board: this.lessonBoard, feedback: null, controls: null, getEngine, praise });
    this.diagRunner = new TaskRunner({ board: this.diagBoard, feedback: $('#diag-feedback'), controls: $('#diag-choices'), getEngine, praise });
    this.trainRunner = new TaskRunner({ board: this.trainBoard, feedback: $('#train-feedback'), controls: $('#train-choices'), getEngine, praise });
    this.bind();
  }

  save() { this.store.set('lenso.progress', this.progress); }
  fx(host, big) { celebrate(host, { big, enabled: this.settings.effects }); }

  async load() {
    try {
      this.index = await (await fetch('lessons/index.json')).json();
      this.diag = await (await fetch('data/diagnose.json')).json();
    } catch (e) {
      console.error(e);
      $('#blocks').innerHTML = '<p class="empty">Die Lektionen konnten nicht geladen werden.</p>';
      return;
    }
    this.renderOverview();
  }

  bind() {
    $('#blocks').addEventListener('click', (e) => {
      const go = e.target.closest('[data-unlock]'); if (go) { this.openLesson(go.dataset.unlock); return; }
      const goOp = e.target.closest('[data-unlock-op]'); if (goOp) { this.openings?.open(goOp.dataset.unlockOp); return; }
      const op = e.target.closest('[data-opening]');
      if (op) {
        if (op.dataset.locked) {
          document.querySelectorAll('#blocks .lock-note').forEach((n) => n.remove());
          op.closest('li').insertAdjacentHTML('beforeend', `<p class="lock-note">${esc(op.dataset.locked)} <button class="btn small" type="button" data-unlock-op="${op.dataset.opening}">Trotzdem öffnen</button></p>`);
          return;
        }
        this.openings?.open(op.dataset.opening); return;
      }
      const b = e.target.closest('[data-lesson]'); if (!b) return;
      if (b.dataset.locked) {
        document.querySelectorAll('#blocks .lock-note').forEach((n) => n.remove());
        b.closest('li').insertAdjacentHTML('beforeend', `<p class="lock-note">${esc(b.dataset.locked)} <button class="btn small" type="button" data-unlock="${b.dataset.lesson}">Trotzdem öffnen</button></p>`);
        return;
      }
      this.openLesson(b.dataset.lesson);
    });
    $('#diag-banner').addEventListener('click', (e) => { if (e.target.closest('[data-diag-start]')) this.startDiagnosis(); });
    $('#close-lesson').onclick = () => this.showOverview();
    $('#close-diag').onclick = () => this.showOverview();
    $('#lesson-steps').addEventListener('click', (e) => { const b = e.target.closest('button[data-step]'); if (b) this.showStep(Number(b.dataset.step)); });
    $('#diag-skip').onclick = () => this.diagRunner.solve();
    $('#diag-next').onclick = () => this.nextDiag();
    $('#train-hint').onclick = () => this.trainRunner.hint();
    $('#train-solve').onclick = () => this.trainRunner.solve();
    $('#train-next').onclick = () => (this.reviewMode ? this.nextReview() : this.egMode ? this.nextEndgame() : this.nextPuzzle());
    $('#eg-list')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-eg]'); if (b) this.startEndgame(b.dataset.eg);
      if (e.target.closest('[data-eg-end]')) { this.nextPuzzle(); $('#train-board').scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }
    });
    $('#train-feedback').addEventListener('click', (e) => { const a = e.target.closest('[data-open-lesson]'); if (a) { e.preventDefault(); location.hash = 'lernen'; this.openLesson(a.dataset.openLesson); } });
    $('#review-banner').addEventListener('click', (e) => { if (e.target.closest('[data-review]')) this.startReview(); if (e.target.closest('[data-review-end]')) { this.reviewMode = false; this.egMode = null; this.nextPuzzle(); } });
    $('#train-theme').onchange = () => this.nextPuzzle();
    $('#train-level').onchange = () => this.nextPuzzle();
    document.querySelectorAll('[data-diag-start]').forEach((b) => { b.onclick = () => { location.hash = 'lernen'; this.startDiagnosis(); }; });
  }

  // ---------- Übersicht ----------
  showOverview() {
    this.lessonRunner.stop(); this.diagRunner.stop();
    $('#lesson').hidden = true; $('#diagnose').hidden = true; $('#opening').hidden = true; $('#learn-overview').hidden = false;
    this.renderOverview();
  }

  recommended() {
    const d = this.progress.diagnosis; if (!d) return {};
    const out = {};
    for (const [area, r] of Object.entries(d.areas)) out[area] = r.correct / r.total < 0.75;
    return out;
  }

  renderOverview() {
    if (!this.index) return;
    const d = this.progress.diagnosis; const rec = this.recommended();
    const banner = $('#diag-banner');
    if (!d) {
      banner.innerHTML = `<div><p class="kicker">Empfohlener Start</p><h2>Diagnosetest</h2>
        <p>24 kurze Aufgaben zeigen, welche Teile von Block A du auffrischen solltest. Dauer etwa 15 Minuten.</p></div>
        <button class="btn primary" type="button" data-diag-start>Test starten</button>`;
    } else {
      banner.innerHTML = `<div><p class="kicker">Dein Diagnosetest vom ${new Date(d.date).toLocaleDateString('de-DE')}</p>
        <div class="diag-chips">${Object.keys(this.diag.areas).filter((a) => d.areas[a]).map((a) => [a, d.areas[a]]).map(([a, r]) => `<span class="chip ${rec[a] ? 'warn' : 'okc'}">${esc(this.diag.areas[a].name)} ${r.correct}/${r.total}</span>`).join('')}</div></div>
        <button class="btn" type="button" data-diag-start>Test wiederholen</button>`;
    }
    const lessonsByBlock = (L) => this.index.filter((x) => x.block === L);
    const st = this.lessonStates();
    $('#blocks').innerHTML = BLOCKS.map(([l, t, a, v, n]) => {
      const ls = lessonsByBlock(l);
      const items = l === 'D' && this.openings ? this.openings.listItems(!this.aDone && !this.openings.index?.some((o) => this.openings.status(o.id))) : ls.map((x, i) => {
        const p = this.progress.lessons[x.id]; const s = st[x.id];
        let tag = p?.passed ? starsSvg(p.stars, 16) : (d && rec[x.area] ? '<span class="chip warn">empfohlen</span>' : (d && rec[x.area] === false && l === 'A' ? '<span class="chip okc">sicher</span>' : ''));
        if (!p?.passed && s.next) tag = '<span class="chip next">als Nächstes</span>' + tag;
        if (s.locked) tag = '<span class="lock" aria-hidden="true">🔒</span>';
        // Trennzeile vor der ersten Lektion der Vertiefungsstufe
        const sep = x.stage === 'vertiefung' && ls[i - 1]?.stage !== 'vertiefung' ? '<li class="stage-sep" aria-hidden="true">Vertiefung</li>' : '';
        return `${sep}<li><button type="button" class="lesson-link${s.locked ? ' locked' : ''}" data-lesson="${x.id}"${s.locked ? ` data-locked="${esc(s.why)}"` : ''}><span>${esc(x.title)}${s.locked ? '<small class="sr-only"> – noch gesperrt</small>' : ''}${x.stage === 'vertiefung' ? '<small class="sr-only"> (Vertiefung)</small>' : ''}</span>${tag}</button></li>`;
      }).join('');
      return `<article class="block panel">
        <div class="block-head"><span class="letter">${l}</span><h3>${esc(t)}</h3></div>
        ${l === 'D' ? '<div class="op-search-slot"></div>' : ''}
        ${items ? `<ul class="lesson-list">${items}</ul>` : ''}
        <div class="stage"><p class="stage-name">Aufbau</p><p>${esc(a)}</p></div>
        <div class="stage"><p class="stage-name">Vertiefung</p><p>${esc(v)}</p></div>
        <p class="count">${l === 'D' ? `${this.openings?.index?.length || 0} Eröffnungen: Startrepertoire und Kompendium` : `${ls.length} von rund ${n} Lektionen verfügbar`}</p>
      </article>`;
    }).join('');
    this.opsearch?.mount($('#blocks .op-search-slot'));
  }

  // Freischaltung (Abschnitt 5.1, F275): In Block A schaltet jede bestandene Lektion die nächste frei;
  // Bereiche, die der Diagnosetest als sicher ausweist, sind sofort frei. Die Aufbaustufen der Blöcke B bis E
  // werden frei, sobald Block A geschafft ist, die Vertiefung eines Blocks nach seiner Aufbaustufe.
  // Gesperrte Lektionen lassen sich trotzdem öffnen – die Sperre ist eine Empfehlung.
  lessonStates() {
    const P = this.progress.lessons; const rec = this.recommended(); const d = this.progress.diagnosis;
    const passed = (id) => !!P[id]?.passed; const touched = (id) => !!P[id];
    const safe = (x) => !!d && rec[x.area] === false;
    const A = this.index.filter((x) => x.block === 'A');
    const out = {};
    let prevOk = true; let nextSet = false;
    for (const x of A) {
      const open = prevOk || safe(x) || touched(x.id);
      out[x.id] = { locked: !open, why: open ? '' : `Wird frei, sobald du „${A[A.indexOf(x) - 1]?.title}“ bestanden hast.` };
      if (open && !passed(x.id) && !nextSet && !safe(x)) { out[x.id].next = true; nextSet = true; }
      prevOk = passed(x.id) || safe(x);
    }
    const aDone = this.aDone = A.every((x) => passed(x.id) || safe(x));
    for (const x of this.index.filter((y) => y.block !== 'A')) {
      const aufbauDone = this.index.filter((y) => y.block === x.block && y.stage === 'aufbau').every((y) => passed(y.id));
      const open = touched(x.id) || (x.stage === 'aufbau' ? aDone : aufbauDone);
      out[x.id] = { locked: !open, why: open ? '' : x.stage === 'aufbau' ? 'Wird frei, sobald Block A geschafft ist – bestanden oder im Diagnosetest als sicher erkannt.' : 'Wird frei, sobald die Aufbaustufe dieses Blocks bestanden ist.' };
    }
    return out;
  }

  // ---------- Lektion ----------
  async openLesson(id) {
    try { this.L = await (await fetch(`lessons/${id}.json`)).json(); } catch (e) { console.error(e); return; }
    $('#learn-overview').hidden = true; $('#diagnose').hidden = true; $('#opening').hidden = true; $('#lesson').hidden = false;
    $('#lesson-kicker').textContent = `Block ${this.L.block} · ${this.L.stage === 'aufbau' ? 'Aufbaustufe' : 'Vertiefung'}`;
    $('#lesson-title').textContent = this.L.title;
    this.results = [];
    this.showStep(0);
    window.scrollTo(0, 0);
  }

  showStep(i) {
    const L = this.L; this.step = i;
    document.querySelectorAll('#lesson-steps button').forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.step) === i)));
    this.lessonRunner.stop();
    const b = this.lessonBoard; b.setInteractive(false); b.setArrows([]); b.setHighlights({});
    const body = $('#lesson-body');
    if (i === 0) {
      this.page = 0;
      const render = () => {
        const p = L.explain[this.page];
        body.innerHTML = `<div class="explain">${p.text.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
          <div class="step-nav"><button class="btn" type="button" id="ex-prev" aria-label="Zurück">‹</button>
          <button class="btn" type="button" id="ex-next" aria-label="Weiter">›</button>
          <span class="count-txt">Seite ${this.page + 1} von ${L.explain.length}</span></div>
          ${this.page === L.explain.length - 1 ? '<button class="btn primary" type="button" id="ex-go">Weiter zur Vorführung</button>' : ''}`;
        b.setOrientation(p.orientation || 'w');
        b.setPosition(p.fen, { animate: false });
        b.setHighlights({ check: kingCheck(p.fen), marks: p.marks });
        b.setArrows(p.arrows || []);
        $('#ex-prev').disabled = this.page === 0;
        $('#ex-next').disabled = this.page === L.explain.length - 1;
        $('#ex-prev').onclick = () => { this.page--; render(); };
        $('#ex-next').onclick = () => { this.page++; render(); };
        if ($('#ex-go')) $('#ex-go').onclick = () => this.showStep(1);
      };
      render();
    } else if (i === 1) {
      const D = L.demo; let k = 0;
      body.innerHTML = `<div class="step-nav"><button class="btn" type="button" id="demo-prev" aria-label="Zurück">‹</button>
        <button class="btn" type="button" id="demo-next" aria-label="Weiter">›</button><span class="count-txt" id="demo-count"></span></div>
        <p class="comment" id="demo-comment"></p>`;
      const render = () => {
        const c = new Chess(D.fen); let last = null;
        for (let j = 0; j < k; j++) { const m = c.move(D.moves[j].san); last = [m.from, m.to]; }
        b.setOrientation(D.orientation || new Chess(D.fen).turn());
        b.setPosition(c.fen(), { animate: true });
        b.setHighlights({ last, check: kingCheck(c.fen()), marks: k ? D.moves[k - 1].marks : D.marks });
        b.setArrows(k ? D.moves[k - 1].arrows || [] : []);
        const startNo = Number(D.fen.split(' ')[5]) || 1; const blackStart = new Chess(D.fen).turn() === 'b';
        let label = '';
        if (k) {
          const idx = k - 1 + (blackStart ? 1 : 0);
          const no = startNo + Math.floor(idx / 2);
          label = `<strong>${no}.${idx % 2 ? ' …' : ''} ${esc(germanSan(new Chess(this.fenAt(D, k - 1)).move(D.moves[k - 1].san).san))}</strong> – `;
        }
        $('#demo-comment').innerHTML = label + esc(k ? D.moves[k - 1].text : D.intro);
        $('#demo-count').textContent = `Schritt ${k + 1} von ${D.moves.length + 1}`;
        $('#demo-prev').disabled = k === 0; $('#demo-next').disabled = k === D.moves.length;
        if (k === D.moves.length && !$('#demo-go')) body.insertAdjacentHTML('beforeend', '<button class="btn primary" type="button" id="demo-go">Jetzt selbst üben</button>');
        if ($('#demo-go')) $('#demo-go').onclick = () => this.showStep(2);
      };
      $('#demo-prev').onclick = () => { k = Math.max(0, k - 1); render(); };
      $('#demo-next').onclick = () => { if (k < D.moves.length) { k++; render(); playMove(D.moves[k - 1].san); } };
      render();
    } else if (i === 2) {
      this.results = []; this.runPractice(0);
    } else {
      this.runApply();
    }
  }
  fenAt(D, n) { const c = new Chess(D.fen); for (let j = 0; j < n; j++) c.move(D.moves[j].san); return c.fen(); }

  taskPanel(title, prompt) {
    $('#lesson-body').innerHTML = `<p class="kicker">${esc(title)}</p><p class="prompt">${esc(prompt)}</p>
      <div class="choices" id="lesson-choices"></div>
      <p class="feedback" id="lesson-feedback" aria-live="polite"></p>
      <div class="actions"><button class="btn" type="button" id="lt-hint">Hinweis</button>
      <button class="btn" type="button" id="lt-solve">Lösung zeigen</button>
      <button class="btn primary" type="button" id="lt-next" disabled>Weiter</button></div>`;
    this.lessonRunner.feedbackEl = $('#lesson-feedback');
    this.lessonRunner.controlsEl = $('#lesson-choices');
    $('#lt-hint').onclick = () => this.lessonRunner.hint();
    $('#lt-solve').onclick = () => this.lessonRunner.solve();
  }

  runPractice(n) {
    const L = this.L; const t = L.practice[n];
    this.taskPanel(`Übung ${n + 1} von ${L.practice.length}`, t.prompt);
    this.lessonRunner.run(t, {
      mode: 'lesson',
      onDone: (r) => {
        this.results[n] = r;
        const rw = this.rewards.task({ solved: r.solved, firstTry: r.firstTry, themes: t.source?.themes || [] });
        if (r.solved) { this.fx($('#lesson-board').parentElement, false); if (rw.extra) this.appendFeedback(' ' + rw.extra); }
        $('#lt-hint').disabled = true; $('#lt-solve').disabled = true;
        const nx = $('#lt-next'); nx.disabled = false;
        nx.textContent = n + 1 < L.practice.length ? 'Nächste Übung' : 'Ergebnis ansehen';
        nx.onclick = () => (n + 1 < L.practice.length ? this.runPractice(n + 1) : this.lessonResult());
      },
    });
  }
  appendFeedback(txt) { const el = this.lessonRunner.feedbackEl; if (el) el.textContent += txt; }

  lessonResult() {
    const L = this.L; const total = L.practice.length;
    const first = this.results.filter((r) => r && r.firstTry).length;
    const own = this.results.filter((r) => r && r.solved).length;
    // Bestanden: mindestens 80 % selbst gelöst (Fehlversuche und Hinweise erlaubt, nicht „Lösung zeigen“).
    // Sterne nach Treffern beim ersten Versuch: 3 = alle, 2 = mindestens 75 %, 1 = sonst.
    const passed = own / total >= PASS;
    const stars = !passed ? 0 : first === total ? 3 : first / total >= 0.75 ? 2 : 1;
    const prev = this.progress.lessons[L.id];
    let pts = 0;
    if (passed && !prev?.passed) pts = this.rewards.lesson({ passed, stars });
    else if (passed && prev && stars > (prev.stars || 0)) { pts = 10 * (stars - (prev.stars || 0)); this.rewards.bonus(pts); if (stars === 3) this.rewards.award('drei-sterne'); this.rewards.save(); }
    this.progress.lessons[L.id] = { passed: passed || !!prev?.passed, stars: Math.max(stars, prev?.stars || 0), date: Date.now(), score: `${first}/${total}` };
    this.save();
    this.lessonRunner.stop();
    const title = !passed ? 'Noch nicht ganz' : stars === 3 ? 'Fehlerfrei – Lektion bestanden!' : stars === 2 ? 'Lektion bestanden!' : 'Bestanden – mit etwas Hilfe.';
    const detail = `${first} von ${total} Übungen beim ersten Versuch, ${own} von ${total} selbst gelöst.`;
    const advice = passed ? (stars < 3 ? ' Wiederhole die Übungen, um mehr Sterne zu holen.' : '') : ` Zum Bestehen brauchst du ${Math.ceil(PASS * total)} selbst gelöste Übungen – ein zweiter Durchgang sitzt meist.`;
    $('#lesson-body').innerHTML = `<div class="result-card ${passed ? 'win' : ''}">
      ${passed ? starsSvg(stars) : ''}
      <h2>${title}</h2>
      <p>${detail}${advice}</p>
      ${pts ? `<p class="pts">+${pts} Punkte</p>` : ''}
      <div class="actions"><button class="btn ${passed ? 'primary' : ''}" type="button" id="res-apply">Weiter zu „Anwenden“</button>
      <button class="btn ${passed ? '' : 'primary'}" type="button" id="res-again">Übungen wiederholen</button></div></div>`;
    if (passed) { this.fx($('#lesson-board').parentElement, true); setTimeout(() => play('win'), 300); }
    $('#res-apply').onclick = () => this.showStep(3);
    $('#res-again').onclick = () => this.showStep(2);
  }

  applyLevel(A) { return A.level === 'auto' || !A.level ? (this.currentLevel ? this.currentLevel() : 3) : A.level; }

  runApply() {
    const A = this.L.apply;
    if (A.type === 'game') {
      // Themenpartie (F440): Partie ab einer Lektionsstellung mit Auftrag und prüfbaren Zielen
      const color = A.color || (A.fen ? new Chess(A.fen).turn() : 'w');
      const goals = A.goals ? `<ul class="goal-list">${A.goals.map((g) => `<li class="open"><span aria-hidden="true">○</span> ${esc(g.text)}</li>`).join('')}</ul>` : '';
      $('#lesson-body').innerHTML = `<p class="kicker">${A.goals ? 'Themenpartie' : 'Anwenden'}</p><p class="prompt">${esc(A.text)}</p>${goals}
        <button class="btn primary big" type="button" id="apply-game">Partie gegen Stufe ${this.applyLevel(A)} starten</button>
        ${A.goals ? '<p class="fine">Die App prüft die Ziele während der Partie und zeigt sie neben dem Brett.</p>' : ''}`;
      this.lessonBoard.setOrientation(color); this.lessonBoard.setPosition(A.fen || new Chess().fen(), { animate: false });
      $('#apply-game').onclick = () => this.startGame({ color, level: this.applyLevel(A), fen: A.fen, task: A.task, goals: A.goals });
      return;
    }
    this.taskPanel('Anwenden gegen den Computer', A.text);
    $('#lt-hint').hidden = true;
    $('#lt-solve').textContent = 'Neu starten';
    $('#lt-solve').onclick = () => this.runApply();
    this.lessonRunner.run(A, {
      mode: 'lesson',
      onDone: (r) => {
        $('#lt-solve').disabled = false;
        const nx = $('#lt-next'); nx.disabled = false; nx.textContent = 'Zur Übersicht'; nx.onclick = () => this.showOverview();
        if (r.solved) { this.fx($('#lesson-board').parentElement, true); this.rewards.task({ solved: true, firstTry: true }); }
      },
    });
  }

  // ---------- Diagnosetest (F270) ----------
  startDiagnosis() {
    if (!this.diag) return;
    $('#learn-overview').hidden = true; $('#lesson').hidden = true; $('#opening').hidden = true; $('#diagnose').hidden = false;
    $('#diag-run').hidden = false; $('#diag-result').hidden = true;
    $('#close-diag').textContent = '‹ Test abbrechen';
    this.dIdx = 0; this.dRes = [];
    this.runDiag();
    window.scrollTo(0, 0);
  }
  runDiag() {
    const t = this.diag.tasks[this.dIdx];
    const n = this.diag.tasks.length;
    $('#diag-progress').style.width = `${(this.dIdx / n) * 100}%`;
    $('#diag-count').textContent = `Aufgabe ${this.dIdx + 1} von ${n}`;
    $('#diag-prompt').textContent = t.prompt;
    $('#diag-next').disabled = true; $('#diag-skip').disabled = false;
    this.diagRunner.run(t, {
      mode: 'test',
      onDone: (r) => {
        this.dRes[this.dIdx] = { area: t.area, ok: r.solved && !r.usedHint };
        if (r.solved && !r.usedHint) this.fx($('#diag-board').parentElement, false);
        this.rewards.task({ solved: r.solved && !r.usedHint, firstTry: r.solved && !r.usedHint, themes: t.source?.themes || [] });
        $('#diag-skip').disabled = true;
        const nx = $('#diag-next'); nx.disabled = false;
        nx.textContent = this.dIdx + 1 < n ? 'Nächste Aufgabe' : 'Auswertung';
      },
    });
  }
  nextDiag() {
    if (this.dIdx + 1 < this.diag.tasks.length) { this.dIdx++; this.runDiag(); return; }
    // Auswertung
    const areas = {};
    for (const r of this.dRes) { areas[r.area] = areas[r.area] || { correct: 0, total: 0 }; areas[r.area].total++; if (r.ok) areas[r.area].correct++; }
    this.progress.diagnosis = { date: Date.now(), areas };
    this.save();
    const pts = this.rewards.diagnosis();
    this.diagRunner.stop();
    $('#diag-progress').style.width = '100%';
    $('#diag-run').hidden = true; $('#diag-result').hidden = false;
    $('#close-diag').textContent = '‹ Zur Übersicht';
    const total = this.dRes.filter((r) => r.ok).length;
    const rows = Object.entries(this.diag.areas).map(([a, info]) => {
      const r = areas[a] || { correct: 0, total: 0 }; const pct = r.total ? Math.round((r.correct / r.total) * 100) : 0; const weak = pct < 75;
      const lesson = this.index.find((x) => x.block === 'A' && x.area === a) || (info.lesson ? this.index.find((x) => x.id === info.lesson) : null);
      return `<div class="bar-row"><div class="bar-label"><strong>${esc(info.name)}</strong><span>${r.correct} von ${r.total}</span></div>
        <div class="bar"><span style="width:${pct}%" class="${weak ? 'weak' : ''}"></span></div>
        <p class="bar-note">${weak ? 'Auffrischen empfohlen' + (lesson ? `: <button class="linklike" type="button" data-lesson="${lesson.id}">${esc(lesson.title)}</button>` : ' – Lektionen folgen') : 'Sitzt – kannst du überspringen.'}</p></div>`;
    }).join('');
    $('#diag-result').innerHTML = `<div class="result-card win">${starsSvg(total >= 20 ? 3 : total >= 14 ? 2 : 1)}
      <h2>Diagnose abgeschlossen</h2><p>${total} von ${this.dRes.length} Aufgaben richtig. +${pts} Punkte</p></div>
      <div class="bars">${rows}</div>
      <div class="actions"><button class="btn primary" type="button" id="diag-done">Zur Lernübersicht</button></div>`;
    this.fx($('#diag-board').parentElement, true);
    setTimeout(() => play('win'), 300);
    $('#diag-done').onclick = () => this.showOverview();
    $('#diag-result').onclick = (e) => { const b = e.target.closest('[data-lesson]'); if (b) this.openLesson(b.dataset.lesson); };
  }

  // ---------- Taktik nach Themen (Üben) ----------
  // ---------- Meine Fehler wiederholen (Wiederholungsliste aus der Nachanalyse) ----------
  reviewDue() { const now = Date.now(); return this.store.get('lenso.review', []).filter((x) => x.due <= now).sort((a, b) => a.due - b.due); }
  renderReviewBanner() {
    const all = this.store.get('lenso.review', []); const due = this.reviewDue();
    const el = $('#review-banner');
    if (!all.length) { el.hidden = true; return; }
    el.hidden = false;
    if (this.reviewMode) {
      el.innerHTML = `<div><p class="kicker">Meine Fehler wiederholen</p><p>${due.length ? `Noch ${due.length} fällig.` : 'Für heute alles wiederholt.'} Richtig beim ersten Versuch: Die Stellung kommt in 1, 3, 7, 14, dann 30 Tagen wieder.</p></div>
        <button class="btn" type="button" data-review-end>Zu den Taktikaufgaben</button>`;
      return;
    }
    const next = all.reduce((a, b) => (a.due < b.due ? a : b));
    el.innerHTML = `<div><p class="kicker">Aus deinen Partien</p><h2>Meine Fehler wiederholen</h2>
      <p>${all.length} ${all.length === 1 ? 'Stellung' : 'Stellungen'} aus deinen Auswertungen, ${due.length ? `<b>${due.length} jetzt fällig</b>` : `nächste am ${new Date(next.due).toLocaleDateString('de-DE')}`}.</p></div>
      ${due.length ? '<button class="btn primary" type="button" data-review>Jetzt wiederholen</button>' : ''}`;
  }
  startReview() { this.reviewMode = true; this.nextReview(); }
  nextReview() {
    const due = this.reviewDue();
    this.renderReviewBanner();
    if (!due.length) {
      this.reviewMode = false; this.renderReviewBanner();
      $('#train-filters').hidden = false;
      $('#train-feedback').className = 'feedback ok'; $('#train-feedback').textContent = 'Alle fälligen Fehler wiederholt – stark!';
      return;
    }
    const it = due[0]; this.curReview = it;
    $('#train-filters').hidden = true;
    const motif = it.motif && MOTIFS[it.motif] ? MOTIFS[it.motif].label : null;
    $('#train-kicker').textContent = `Aus deiner Partie vom ${new Date(it.date).toLocaleDateString('de-DE')} · dort gespielt: ${it.playedSan} (${it.j === 'patzer' ? 'Patzer' : 'Fehler'})`;
    $('#train-task').textContent = `${it.fen.split(' ')[1] === 'w' ? 'Weiß' : 'Schwarz'} am Zug. Finde einen besseren Zug als in deiner Partie.`;
    $('#train-link').hidden = true;
    $('#train-hint').disabled = false; $('#train-solve').disabled = false; $('#train-next').classList.remove('primary');
    const task = { type: 'engine', fen: it.fen, val: it.val, best: it.best,
      hints: [motif ? `Achte auf: ${motif}.` : 'Prüfe zuerst alle Schachgebote, Schlagzüge und Drohungen – für beide Seiten.'],
      explain: `In der Partie hattest du ${it.playedSan} gespielt.` };
    this.trainRunner.run(task, {
      mode: 'train',
      onDone: (r) => {
        const list = this.store.get('lenso.review', []); const x = list.find((y) => y.id === it.id);
        if (x) {
          if (r.firstTry) { x.streak = (x.streak || 0) + 1; x.interval = [1, 3, 7, 14, 30][Math.min(x.streak - 1, 4)]; }
          else { x.streak = 0; x.interval = 1; }
          x.due = Date.now() + x.interval * 864e5;
          const keep = x.streak >= 5 ? list.filter((y) => y.id !== it.id) : list;
          this.store.set('lenso.review', keep);
        }
        const rw = this.rewards.task({ solved: r.solved, firstTry: r.firstTry, themes: [] });
        if (r.solved) { this.fx($('#train-board').parentElement, false); if (rw.extra) $('#train-feedback').textContent += ' ' + rw.extra; }
        $('#train-hint').disabled = true; $('#train-solve').disabled = true;
        $('#train-next').classList.add('primary'); $('#train-next').focus();
        this.renderReviewBanner();
      },
    });
  }

  async enterTrain() {
    if (!this.puzzles) {
      $('#train-feedback').textContent = 'Aufgaben werden geladen …';
      try { this.puzzles = await (await fetch('data/puzzles.json')).json(); } catch (e) { $('#train-feedback').textContent = 'Die Aufgaben konnten nicht geladen werden.'; return; }
      const counts = {};
      for (const p of this.puzzles) for (const t of p.t) if (THEME_DE[t]) counts[t] = (counts[t] || 0) + 1;
      $('#train-theme').innerHTML = '<option value="">Alle Themen</option>' + Object.keys(THEME_DE).filter((t) => counts[t])
        .map((t) => `<option value="${t}">${esc(THEME_DE[t])} (${counts[t]})</option>`).join('');
      $('#train-theme').value = this.progress.train.theme || '';
      $('#train-level').value = this.progress.train.level || '900-1299';
    }
    this.renderEndgames();
    if (!this.current && !this.reviewMode && !this.egMode) this.nextPuzzle(); else this.renderReviewBanner();
  }
  // ---------- Endspiele ausspielen (Üben) ----------
  renderEndgames() {
    const el = $('#eg-list'); if (!el) return;
    const st = this.store.get('lenso.endgames', {});
    const done = ENDGAMES.filter((e) => st[e.id]?.done).length;
    el.innerHTML = `<p class="count">${done} von ${ENDGAMES.length} geschafft</p><ul class="lesson-list eg-list">${ENDGAMES.map((e) => `<li><button type="button" class="lesson-link${this.egMode === e.id ? ' cur' : ''}" data-eg="${e.id}"><span>${e.title}<small class="op-sub">${e.goalText === 'halten' ? 'Remis halten' : 'Gewinnen'} · ${e.task.fen.split(' ')[1] === 'w' ? 'mit Weiß' : 'mit Schwarz'}</small></span>${st[e.id]?.done ? '<span class="chip okc">✓ geschafft</span>' : ''}</button></li>`).join('')}</ul>${this.egMode ? '<button class="btn small" type="button" data-eg-end>Zurück zu den Taktikaufgaben</button>' : ''}`;
  }
  startEndgame(id) {
    const eg = ENDGAMES.find((e) => e.id === id); if (!eg) return;
    this.reviewMode = false; this.egMode = id; this.renderReviewBanner();
    $('#train-filters').hidden = true; $('#train-link').hidden = true;
    $('#train-kicker').textContent = `Endspiel · ${eg.goalText === 'halten' ? 'Remis halten' : 'Gewinnen'} gegen den Computer`;
    $('#train-task').textContent = eg.task.prompt;
    $('#train-hint').disabled = false; $('#train-solve').disabled = true;
    $('#train-next').textContent = 'Nächstes Endspiel'; $('#train-next').classList.remove('primary');
    this.renderEndgames();
    $('#train-board').scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    this.trainRunner.run(eg.task, {
      mode: 'train',
      onDone: (r) => {
        const st = this.store.get('lenso.endgames', {});
        st[id] = { done: !!(st[id]?.done || r.solved), tries: (st[id]?.tries || 0) + 1, last: Date.now() };
        this.store.set('lenso.endgames', st);
        const rw = this.rewards.task({ solved: r.solved, firstTry: r.firstTry, themes: [] });
        if (r.solved) { this.fx($('#train-board').parentElement, false); if (rw.extra) $('#train-feedback').textContent += ' ' + rw.extra; }
        $('#train-feedback').insertAdjacentHTML('beforeend', ` <a href="#lernen" data-open-lesson="${eg.lesson}">Zur Lektion</a>`);
        $('#train-hint').disabled = true;
        $('#train-next').classList.add('primary'); $('#train-next').focus();
        this.renderEndgames();
      },
    });
  }
  nextEndgame() {
    const st = this.store.get('lenso.endgames', {});
    const i = ENDGAMES.findIndex((e) => e.id === this.egMode);
    const order = [...ENDGAMES.slice(i + 1), ...ENDGAMES.slice(0, i + 1)];
    const next = order.find((e) => !st[e.id]?.done) || order[0];
    this.startEndgame(next.id);
  }

  nextPuzzle() {
    if (this.reviewMode) return;
    if (this.egMode) { this.egMode = null; $('#train-next').textContent = 'Nächste Aufgabe'; $('#train-solve').disabled = false; this.renderEndgames(); }
    $('#train-filters').hidden = false; $('#train-link').hidden = false;
    this.renderReviewBanner();
    if (!this.puzzles) return;
    const theme = $('#train-theme').value; const [lo, hi] = $('#train-level').value.split('-').map(Number);
    this.progress.train.theme = theme; this.progress.train.level = $('#train-level').value;
    const seen = new Set(this.progress.train.seen || []);
    let pool = this.puzzles.filter((p) => p.r >= lo && p.r <= hi && (!theme || p.t.includes(theme)));
    const fresh = pool.filter((p) => !seen.has(p.id));
    if (fresh.length) pool = fresh; else this.progress.train.seen = [];
    if (!pool.length) { $('#train-feedback').textContent = 'Keine Aufgaben in dieser Auswahl.'; return; }
    const p = pool[Math.floor(Math.random() * pool.length)];
    this.current = p;
    this.progress.train.seen = [...(this.progress.train.seen || []), p.id].slice(-600);
    this.save();
    const t = puzzleTask(p);
    const th = p.t.filter((x) => THEME_DE[x]).map((x) => THEME_DE[x]);
    $('#train-kicker').textContent = `${theme ? THEME_DE[theme] : th[0] || 'Taktik'} · Wertung ${p.r}`;
    $('#train-task').textContent = t.prompt;
    $('#train-link').href = `https://lichess.org/training/${encodeURIComponent(p.id)}`;
    $('#train-hint').disabled = false; $('#train-solve').disabled = false;
    $('#train-next').classList.remove('primary');
    this.trainRunner.run(t, {
      mode: 'train',
      onDone: (r) => {
        const st = this.progress.train.stats = this.progress.train.stats || {};
        for (const x of p.t) if (THEME_DE[x]) { st[x] = st[x] || { ok: 0, n: 0 }; st[x].n++; if (r.firstTry) st[x].ok++; }
        this.save();
        const rw = this.rewards.task({ solved: r.solved, firstTry: r.firstTry, themes: p.t.filter((x) => THEME_DE[x]) });
        if (r.solved) { this.fx($('#train-board').parentElement, false); if (rw.extra) $('#train-feedback').textContent += ' ' + rw.extra; }
        $('#train-hint').disabled = true; $('#train-solve').disabled = true;
        $('#train-next').classList.add('primary');
        $('#train-next').focus();
      },
    });
  }
}
