// LensoSchach – Hauptprogramm
import { Chess } from './lib/chess.js';
import { Board, germanSan } from './board.js';
import { EngineController } from './engine.js';
import { LEVELS, levelById, MAX_LEVEL, OLD_TO_NEW, ADAPT_KEY, adaptDefaults, adaptAfterGame, adaptStatus } from './levels.js';
import { Learn } from './learn.js';
import { Openings, STATUS } from './openings.js';
import { OpSearch } from './opsearch.js';
import { evalGoals, goalsHtml } from './goals.js';
import { Analysis, whiteValue, fmtEval, evalWords, terminalValue, fmtScore, gamePositions, judge } from './analysis.js';
import { exportPgn, splitPgn, readPgn, describe as describePgn } from './pgn.js';
import { saveFile, copyText } from './files.js';
import { setupGlossary, renderLexicon } from './glossary.js';
import { EvalBar } from './evalbar.js';
import { setupBackup } from './backup.js';
import { Trainer, cachePut, LEVELS as TRAINER_LEVELS } from './trainer.js';
import { configureSound, play, playMove } from './sound.js';
import { Rewards, BADGES, DAILY_GOAL, celebrate, RANKS, TIERS } from './reward.js';
import { THEME_DE } from './tasks.js';
import { getSample, explainWithClaude, noteFailure, claudeDisabled } from './claude.js';
import { claudeBoxInner, claudeError } from './analysis.js';
import { Editor, checkFen } from './editor.js';
import { touched, status as syncStatus, onStatus as onSyncStatus, applyPending } from './sync.js';

{
  // ---------- Speicher (Abschnitt 7, D020): Browserspeicher, im Artefakt gespiegelt in die Datenbank (sync.js) ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); touched(k); } catch (_) { /* ohne Speicher weiter */ } },
    remove(k) { try { localStorage.removeItem(k); touched(k); } catch (_) { /* ohne Speicher weiter */ } },
  };
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const START = new Chess().fen();
  let currentView = 'spielen';

  // ---------- Einstellungen ----------
  const settings = Object.assign({ design: 'klassisch', showLegal: true, coords: true, animate: true, effects: true, showEval: true, trainer: 'anfrage', sound: true, soundMoves: true, soundFx: true, volume: 0.7, boardColors: 'design', sqLight: '#f0d9b5', sqDark: '#b58863', claude: true }, store.get('lenso.settings', {}));
  const boards = [];
  // Brettfarben (Abschnitt 9): Voreinstellungen oder eigene Farben; „design“ folgt der Gestaltung
  const BOARD_COLORS = {
    holz: ['#ecd3a8', '#a6713d'], braun: ['#f0d9b5', '#b58863'], gruen: ['#eeeed2', '#769656'],
    blau: ['#dee3e6', '#8ca2ad'], grau: ['#e3e3e0', '#9a9a96'], marmor: ['#efefef', '#7f8c99'],
  };
  function applySettings() {
    document.documentElement.dataset.design = settings.design;
    const pair = settings.boardColors === 'eigene' ? [settings.sqLight, settings.sqDark] : BOARD_COLORS[settings.boardColors];
    const rs = document.documentElement.style;
    if (pair) { rs.setProperty('--sq-light', pair[0]); rs.setProperty('--sq-dark', pair[1]); } else { rs.removeProperty('--sq-light'); rs.removeProperty('--sq-dark'); }
    configureSound({ on: settings.sound, moves: settings.soundMoves, fx: settings.soundFx, volume: settings.volume });
    const st = document.querySelector('#sound-toggle');
    if (st) { st.setAttribute('aria-pressed', String(!settings.sound)); st.setAttribute('aria-label', settings.sound ? 'Klänge ausschalten' : 'Klänge einschalten'); st.classList.toggle('muted', !settings.sound); }
    for (const b of boards) {
      b.setOption('showLegal', settings.showLegal);
      b.setOption('animate', settings.animate);
      b.setOption('coords', settings.coords);
    }
    store.set('lenso.settings', settings);
  }
  const newBoard = (el, opts) => {
    const b = new Board(el, Object.assign({ showLegal: settings.showLegal, coords: settings.coords, animate: settings.animate }, opts));
    boards.push(b);
    return b;
  };
  document.documentElement.dataset.design = settings.design;

  // ---------- Engine ----------
  const engine = new EngineController((s) => {
    const el = $('#engine-status');
    el.dataset.kind = s.kind;
    el.lastElementChild.textContent = s.kind === 'loading' ? s.label : 'Engine: ' + s.label;
  });
  // Eigene Engine für Übungen, damit eine laufende Partie nicht unterbrochen wird; startet erst bei Bedarf
  let trainEngine = null;
  const getTrainEngine = () => (trainEngine ||= new EngineController(() => {}));
  // Und eine für die Nachanalyse
  let anEngine = null;
  const getAnEngine = () => (anEngine ||= new EngineController(() => {}));
  // Und eine für die Bewertungsleiste in der Partie
  let evalEngine = null;
  const getEvalEngine = () => (evalEngine ||= new EngineController(() => {}));

  // ---------- Stärkestufen: Umstellung auf 10 Stufen und automatische Anpassung (F310) ----------
  if (store.get('lenso.levelScale', 3) !== 10) {
    const map = (l) => OLD_TO_NEW[l] || 3;
    const games = store.get('lenso.games', []);
    store.set('lenso.games', games.map((g) => ({ ...g, level: map(g.level) })));
    const cur = store.get('lenso.game', null);
    if (cur) store.set('lenso.game', { ...cur, level: map(cur.level) });
    if (!store.get(ADAPT_KEY, null)) store.set(ADAPT_KEY, { ...adaptDefaults(), level: cur ? map(cur.level) : 3 });
    store.set('lenso.levelScale', 10);
  }
  let adapt = { ...adaptDefaults(), ...store.get(ADAPT_KEY, {}) };
  const saveAdapt = () => store.set(ADAPT_KEY, adapt);

  // ---------- Motivation und Rückmeldung (Abschnitt 5.6) ----------
  const toast = (title, text) => {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--gold)"/><path d="M12 5.5l1.9 3.9 4.3.6-3.1 3 .7 4.3L12 15.3l-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill="#fff"/></svg><div><b>${esc(title)}</b><span>${esc(text)}</span></div>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, 4200);
  };
  const rewards = new Rewards(store, {
    onChange: () => renderDaily(true),
    onBadge: (b) => toast('Abzeichen: ' + b.name, b.text),
    onRankUp: (r) => { toast('Aufstieg: ' + r.name, `Neuer Rang in der Stufe ${r.tier.name}.`); play('rankup'); },
  });
  let lastDaily = null;
  function renderDaily(bump) {
    const n = rewards.todaySolved(); const days = rewards.dayStreak();
    const C = 2 * Math.PI * 8; const k = Math.min(1, n / DAILY_GOAL);
    const el = $('#daily');
    el.classList.toggle('done', n >= DAILY_GOAL);
    el.innerHTML = `<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle class="ring-bg" cx="10" cy="10" r="8" fill="none" stroke-width="3"/><circle class="ring" cx="10" cy="10" r="8" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - k)}" transform="rotate(-90 10 10)"/></svg>` +
      `<span>${Math.min(n, DAILY_GOAL)}/${DAILY_GOAL}<span class="d-word"> heute</span></span>${days > 1 ? `<span class="streak">· ${days} Tage in Folge</span>` : ''}`;
    el.setAttribute('aria-label', `Tagesziel: ${n} von ${DAILY_GOAL} Aufgaben gelöst${days > 1 ? `, ${days} Tage in Folge` : ''}. Zum Fortschritt.`);
    const key = `${n}|${days}`;
    if (bump && lastDaily !== null && key !== lastDaily) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    lastDaily = key;
    if (currentView === 'fortschritt') renderProgress();
  }

  // ---------- Partie gegen den Computer ----------
  let G = null;
  const playBoard = newBoard($('#play-board'), {
    legalMoves: (sq) => G.chess.moves({ square: sq, verbose: true }).map((m) => ({ to: m.to, promotion: m.promotion })),
    canPick: (sq, code) => playersTurn() && code[0] === G.color,
    onMove: (from, to, promotion) => {
      const prevFen = G.chess.fen();
      let m; try { m = G.chess.move({ from, to, promotion }); } catch (_) { return false; }
      trainer.hint = null; G.hintMarks = null;
      afterMove();
      userMoved(prevFen, m);
      return true;
    },
  });

  // ---------- Bewertungsleiste (Abschnitt 9) ----------
  const EVAL_DEPTH = 18;
  const playBar = new EvalBar($('#play-evalbar'));
  const evalCache = new Map();
  let evalReq = 0; let evalFen = null; let lastEval = null;
  function showEval(v, depth, pending = false) {
    lastEval = { v, depth, pending };
    playBar.set(v, { orientation: playBoard.opts.orientation, pending });
    const el = $('#play-eval');
    if (v === null) { el.textContent = depth === 'none' ? 'Bewertung nicht verfügbar (Stockfish nicht geladen).' : 'Bewertung wird berechnet …'; return; }
    el.innerHTML = `Bewertung <b>${fmtEval(v)}</b> · ${esc(evalWords(v))}${typeof depth === 'number' ? ` · Tiefe ${depth}` : ''}`;
  }
  async function updateEval(fen, chessAtFen) {
    const on = settings.showEval;
    $('#play-boardrow').classList.toggle('no-eval', !on);
    $('#play-eval').hidden = !on;
    $('#eval-switch').setAttribute('aria-checked', String(on));
    if (!on) { evalReq++; evalFen = null; if (evalEngine) evalEngine.stop(); return; }
    if (fen === evalFen) { if (lastEval) showEval(lastEval.v, lastEval.depth, lastEval.pending); return; }
    evalFen = fen;
    const req = ++evalReq;
    const term = terminalValue(chessAtFen || new Chess(fen));
    if (term !== null) { if (evalEngine) evalEngine.stop(); showEval(term, 'Ende'); return; }
    const cached = evalCache.get(fen);
    if (cached) { showEval(cached.v, cached.depth); return; }
    showEval(lastEval ? lastEval.v : null, lastEval?.depth, true);
    const turn = fen.split(' ')[1];
    const res = await getEvalEngine().analyse(fen, {
      depth: EVAL_DEPTH, movetime: 2000,
      onUpdate: (r) => { if (req === evalReq && r.depth >= 10) showEval(whiteValue(r, turn), r.depth, true); },
    });
    if (req !== evalReq) return;
    if (!res) { if (!getEvalEngine().worker) showEval(null, 'none'); return; }
    const v = whiteValue(res, turn);
    evalCache.set(fen, { v, depth: res.depth });
    cachePut(fen, v, res.pv, res.depth);
    if (evalCache.size > 400) evalCache.delete(evalCache.keys().next().value);
    showEval(v, res.depth);
  }

  // ---------- Trainer in der Partie (Abschnitt 6.2) ----------
  const trainer = new Trainer({
    getEngine: getTrainEngine,
    ui: {
      // Auf schmalen Bildschirmen erscheint die Rückmeldung als Leiste am unteren Rand (ausklappbar)
      show: (html, kind = '') => {
        const el = $('#trainer-msg');
        const more = kind === 'note' ? '<button type="button" class="tr-more" data-tr-more aria-expanded="false">Warum? ▾</button>' : '';
        el.innerHTML = `<div class="tr-bar">${more}<button type="button" class="tr-x" data-tr-close aria-label="Rückmeldung schließen">×</button></div>` + html;
        el.className = 'trainer-msg ' + kind + (kind === 'note' ? ' collapsed' : '');
        el.hidden = false;
      },
      clear: () => { const el = $('#trainer-msg'); el.innerHTML = ''; el.hidden = true; },
    },
  });
  let trChoice = null; // wartet auf „Zurücknehmen“ oder „Trotzdem spielen“
  const feedbackSound = (r) => { if (r.best) setTimeout(() => play(r.verdict || (r.isBest ? 'best' : 'good')), 120); };
  async function userMoved(prevFen, m) {
    const game = G; const lvl = settings.trainer;
    const seq = game.moveSeq = (game.moveSeq || 0) + 1;
    if ((lvl !== 'aktiv' && lvl !== 'rueckmeldung') || G.result) { trainer.ui.clear(); maybeEngineMove(); return; }
    const history = game.chess.history({ verbose: true });
    const tallyAdd = (r) => {
      if (!r.best) return null;
      const t = game.tally = game.tally || { best: 0, gut: 0, ungenau: 0, fehler: 0, patzer: 0 };
      t[r.keptPatzer ? 'patzer' : r.verdict || (r.isBest ? 'best' : 'gut')]++;
      return t;
    };
    if (lvl === 'rueckmeldung') {
      // Rückmeldung ohne Warnung: Der Computer antwortet sofort, die Bewertung erscheint, sobald sie da ist
      trainer.ui.show('<p class="tr-wait">Der Trainer bewertet deinen Zug …</p>', 'wait');
      maybeEngineMove();
      let r = { verdict: null };
      try { r = await trainer.checkMove({ prevFen, fen: history[history.length - 1].after, m, color: game.color, history }); } catch (e) { console.error(e); }
      if (game !== G || seq !== game.moveSeq || r.stale) return;
      trainer.ui.show(trainer.feedback(r, prevFen, m, tallyAdd(r)), r.verdict ? 'note' : 'good');
      feedbackSound(r); offerClaude(r, prevFen, m);
      return;
    }
    game.checking = true; renderGame(false);
    trainer.ui.show('<p class="tr-wait">Der Trainer prüft deinen Zug …</p>', 'wait');
    let r = { verdict: null };
    try { r = await trainer.checkMove({ prevFen, fen: game.chess.fen(), m, color: game.color, history: game.chess.history({ verbose: true }) }); } catch (e) { console.error(e); }
    if (game !== G || r.stale) return;
    if (r.verdict === 'patzer' && !game.result) {
      trainer.ui.show(trainer.patzerPrompt(r), 'warn');
      play('warn');
      const choice = await new Promise((res) => { trChoice = res; });
      trChoice = null;
      if (game !== G) return;
      if (choice === 'undo') {
        game.chess.undo(); game.checking = false; game.result = null; game.reason = '';
        trainer.ui.show('<p>Zug zurückgenommen. Schau dir die Stellung noch einmal an – „Hinweis“ hilft dir weiter.</p>', 'hint');
        saveGame(); renderGame(false); return;
      }
      r.keptPatzer = true;
    }
    game.checking = false;
    trainer.ui.show(trainer.feedback(r, prevFen, m, tallyAdd(r)), r.verdict || r.keptPatzer ? 'note' : 'good');
    if (!r.keptPatzer) feedbackSound(r);
    offerClaude(r, prevFen, m);
    renderGame(false);
    maybeEngineMove();
  }
  // Erklärung durch Claude zur Rückmeldung des Trainers (F460)
  let trClaude = null;
  async function offerClaude(r, prevFen, m) {
    trClaude = null;
    if (!settings.claude || !r.best || claudeDisabled()) return;
    const game = G;
    if (!(await getSample()) || game !== G) return;
    const slot = document.querySelector('#trainer-msg [data-claude-slot]'); if (!slot) return;
    let data; try { data = trainer.claudeData(r, prevFen, m, game.color, game.id); } catch (_) { return; }
    trClaude = { data, slot, busy: false };
    slot.innerHTML = '<button class="btn small claude-btn" type="button" data-tr-claude>Claude erklären lassen</button>';
  }
  async function askTrClaude() {
    const T = trClaude; if (!T || T.busy) return;
    T.busy = true;
    const paint = (st) => { if (trClaude === T && T.slot.isConnected) T.slot.innerHTML = `<div class="claude-box">${claudeBoxInner(st)}</div>`; };
    paint({ busy: true, text: '' });
    try {
      const res = await explainWithClaude(T.data, { onText: (t) => paint({ busy: true, text: t }) });
      paint({ text: res.text, warn: res.warn });
    } catch (err) { noteFailure(err); paint({ err: claudeError(err) }); }
    T.busy = false;
  }
  $('#trainer-msg').addEventListener('click', (e) => {
    const t = e.target.closest('[data-tr]'); if (t && trChoice) { trChoice(t.dataset.tr); return; }
    if (e.target.closest('[data-tr-claude]')) { askTrClaude(); return; }
    if (e.target.closest('[data-tr-close]')) { $('#trainer-msg').hidden = true; return; }
    const mo = e.target.closest('[data-tr-more]');
    if (mo) { const open = $('#trainer-msg').classList.toggle('collapsed') === false; mo.setAttribute('aria-expanded', String(open)); mo.textContent = open ? 'Weniger ▴' : 'Warum? ▾'; return; }
    const l = e.target.closest('[data-lesson]'); if (l) { location.hash = 'lernen'; learn.openLesson(l.dataset.lesson); }
  });
  $('#btn-hint').onclick = async () => {
    if (!playersTurn()) return;
    const fen = G.chess.fen(); const game = G;
    const r = await trainer.nextHint(fen, G.color);
    if (game !== G || G.chess.fen() !== fen || !r) return;
    G.hints = (G.hints || 0) + 1;
    G.hintMarks = r.stage >= 2 ? { fen, from: r.from, to: r.to } : null;
    renderGame(false);
  };
  function setTrainerLevel(l) {
    settings.trainer = l; store.set('lenso.settings', settings);
    document.querySelectorAll('#trainer [data-tl]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tl === l)));
    $('#btn-hint').hidden = l === 'aus';
    $('#trainer-desc').textContent = TRAINER_LEVELS[l] || '';
    if (l === 'aus') trainer.ui.clear();
  }
  document.querySelectorAll('#trainer [data-tl]').forEach((b) => { b.onclick = () => setTrainerLevel(b.dataset.tl); });
  setTrainerLevel(settings.trainer);

  const playersTurn = () => !G.result && G.viewPly === null && !G.thinking && !G.checking && G.chess.turn() === G.color;

  // preset: Zahl der vorgegebenen Eröffnungszüge (F293), die nicht zurückgenommen werden; task: Planauftrag
  function makeGame({ color = 'w', level = adapt.level, fen = START, moves = [], result = null, reason = '', id, preset = 0, task = '', goals = null, clock = null } = {}) {
    const chess = new Chess(fen);
    for (const m of moves) { try { chess.move(m); } catch (_) { break; } }
    // Eine gespeicherte Uhr läuft nach dem Neuladen erst weiter, wenn die Partie wieder zu sehen ist
    const ck = clock && !result ? { ...clock, since: 0, paused: !!clock.run } : clock ? { ...clock, run: null, since: 0 } : null;
    return { id: id || Date.now(), startFen: fen, chess, color, level: Number(level), result, reason, viewPly: null, token: 0, thinking: false, preset: Math.min(preset, chess.history().length), task, goals, clock: ck };
  }

  function saveGame() {
    store.set('lenso.game', { id: G.id, startFen: G.startFen, moves: G.chess.history(), color: G.color, level: G.level, result: G.result, reason: G.reason, preset: G.preset, task: G.task, goals: G.goals, clock: clockSnapshot() });
  }

  // ---------- Schachuhr (F350) ----------
  // Bedenkzeit in Minuten plus Zuschlag je Zug in Sekunden. Die Uhren laufen ab dem ersten Zug der Partie; jeder Zug
  // bekommt den Zuschlag gutgeschrieben. Verlässt du die Ansicht „Spielen“ oder die App, hält die Uhr an.
  const TIME_CONTROLS = { '3+2': [3, 2], '5+3': [5, 3], '10+5': [10, 5], '15+10': [15, 10], '30+0': [30, 0] };
  const clockFor = (tc) => (TIME_CONTROLS[tc] ? { tc, inc: TIME_CONTROLS[tc][1] * 1000, w: TIME_CONTROLS[tc][0] * 60000, b: TIME_CONTROLS[tc][0] * 60000, run: null, since: 0, paused: false } : null);
  const clockLeft = (side) => { const c = G.clock; if (!c) return 0; return c[side] - (c.run === side && c.since ? Date.now() - c.since : 0); };
  function clockSnapshot() {
    const c = G.clock; if (!c) return null;
    return { tc: c.tc, inc: c.inc, w: Math.max(0, clockLeft('w')), b: Math.max(0, clockLeft('b')), run: c.run };
  }
  function clockSettle() { const c = G.clock; if (c && c.run && c.since) { c[c.run] = clockLeft(c.run); c.since = 0; } }
  function clockOnMove(mover) {
    const c = G.clock; if (!c) return;
    const started = !!c.run;
    clockSettle();
    if (started) c[mover] += c.inc;
    c.run = mover === 'w' ? 'b' : 'w';
    c.paused = false; c.since = Date.now();
  }
  function clockStop() { const c = G.clock; if (!c) return; clockSettle(); c.run = null; }
  function clockPause(on) {
    const c = G.clock; if (!c || !c.run || G.result) return;
    if (on && c.since) { clockSettle(); c.paused = true; saveGame(); }
    else if (!on && c.paused) { c.paused = false; c.since = Date.now(); }
    renderClock();
  }
  // Ob eine Seite theoretisch noch mattsetzen kann (vereinfachte Regel für die Zeitüberschreitung)
  function canMate(side) {
    const pcs = G.chess.board().flat().filter((p) => p && p.color === side).map((p) => p.type);
    if (pcs.some((t) => t === 'p' || t === 'r' || t === 'q')) return true;
    const minors = pcs.filter((t) => t === 'b' || t === 'n').length;
    const opp = G.chess.board().flat().filter((p) => p && p.color !== side && p.type !== 'k').length;
    return minors >= 2 || (minors === 1 && opp > 0);
  }
  function clockFlag(side) {
    if (G.result) return;
    G.clock[side] = 0; G.clock.run = null; G.clock.since = 0;
    G.token++; G.thinking = false; engine.stop();
    const other = side === 'w' ? 'b' : 'w';
    if (canMate(other)) { G.result = other === 'w' ? '1-0' : '0-1'; G.reason = 'Zeit überschritten'; }
    else { G.result = '½-½'; G.reason = 'Zeit überschritten, Gegner kann nicht mattsetzen'; }
    recordResult(); saveGame(); renderGame(false);
  }
  const fmtClock = (ms) => {
    if (ms > 0 && ms < 10000) return `0:0${Math.floor(ms / 1000)},${Math.floor((ms % 1000) / 100)}`; // unter 10 s mit Zehnteln
    const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  };
  function renderClock() {
    const bar = $('#clockbar'); if (!bar) return;
    const c = G.clock; bar.hidden = !c;
    if (!c) return;
    const opp = G.color === 'w' ? 'b' : 'w';
    for (const [id, side, who] of [['#clock-opp', opp, 'Computer'], ['#clock-me', G.color, 'Du']]) {
      const el = $(id); const left = clockLeft(side);
      el.querySelector('.ck-time').textContent = fmtClock(left);
      el.querySelector('.ck-who').textContent = who;
      el.classList.toggle('on', c.run === side && !G.result);
      el.classList.toggle('low', left < 20000);
      el.setAttribute('aria-label', `${who}: ${fmtClock(left)} Minuten${c.run === side && !G.result ? (c.paused ? ', angehalten' : ', läuft') : ''}`);
    }
    const [mn, inc] = TIME_CONTROLS[c.tc] || [0, 0];
    $('#clock-tc').textContent = `Bedenkzeit ${mn} Min. + ${inc} s je Zug${c.paused && c.run && !G.result ? ' · angehalten' : ''}`;
  }
  setInterval(() => {
    if (!G || !G.clock) return;
    const c = G.clock;
    if (c.run && c.since && !G.result && clockLeft(c.run) <= 0) clockFlag(c.run);
    renderClock();
  }, 250);
  document.addEventListener('visibilitychange', () => { if (G) clockPause(document.visibilityState === 'hidden' || currentView !== 'spielen'); });

  async function newGame({ color = 'w', level = adapt.level, fen = START, moves = [], task = '', goals = null, tc = '' } = {}) {
    const c = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
    if (G) { G.token++; G.thinking = false; }
    G = makeGame({ color: c, level, fen, moves, preset: moves.length, task, goals });
    G.clock = clockFor(tc);
    trainer.reset(); if (trChoice) trChoice('keep');
    engine.newGame();
    playBoard.setArrows([]);
    playBoard.setOrientation(c);
    saveGame();
    renderGame(false);
    maybeEngineMove();
  }

  function afterMove() {
    G.viewPly = null;
    const mv = G.chess.history({ verbose: true }).pop();
    playMove(mv);
    if (mv) clockOnMove(mv.color);
    checkEnd();
    saveGame();
    renderGame(true);
  }

  function checkEnd() {
    if (G.result) return;
    const c = G.chess;
    if (c.isCheckmate()) { G.result = c.turn() === 'w' ? '0-1' : '1-0'; G.reason = 'Schachmatt'; }
    else if (c.isStalemate()) { G.result = '½-½'; G.reason = 'Patt'; }
    else if (c.isInsufficientMaterial()) { G.result = '½-½'; G.reason = 'Ungenügendes Material'; }
    else if (c.isThreefoldRepetition()) { G.result = '½-½'; G.reason = 'Dreifache Stellungswiederholung'; }
    else if (c.isDrawByFiftyMoves()) { G.result = '½-½'; G.reason = '50-Züge-Regel'; }
    if (G.result) { clockStop(); recordResult(); }
  }

  function outcome() {
    if (!G.result) return null;
    if (G.result === '½-½') return 'remis';
    return (G.result === '1-0') === (G.color === 'w') ? 'sieg' : 'niederlage';
  }

  function recordResult() {
    const games = store.get('lenso.games', []).filter((g) => g.id !== G.id);
    games.unshift({ ...gameRecord(), date: Date.now() });
    store.set('lenso.games', games.slice(0, 50));
    const o = outcome();
    setTimeout(() => play(G.reason === 'Patt' ? 'patt' : o === 'sieg' ? 'win' : o === 'niederlage' ? 'loss' : 'draw'), 260);
    // Automatische Anpassung der Stufe; der vorige Stand bleibt für ein Zurücknehmen erhalten
    const own = G.chess.history({ verbose: true }).slice(G.preset || 0).filter((m) => m.color === G.color).length;
    const prev = adapt;
    const r = adaptAfterGame(adapt, { level: G.level, outcome: o, ownMoves: own, id: G.id });
    G.adaptMsg = '';
    if (r.counted) {
      G.adaptPrev = prev; adapt = r.state; saveAdapt();
      if (r.change > 0) { G.adaptMsg = `Zwei Siege in Folge – nächste Partie auf Stufe ${adapt.level}.`; toast('Stufe ' + adapt.level, `Zwei Siege in Folge: Der Computer spielt ab jetzt auf Stufe ${adapt.level} (${levelById(adapt.level).name}).`); }
      else if (r.change < 0) G.adaptMsg = `Nächste Partie auf Stufe ${adapt.level}, damit es wieder ausgeglichener wird.`;
    }
    // Themenpartie (F440): Auftrag erfüllt?
    const gl = goalState();
    G.goalMsg = '';
    if (gl.length) {
      const ok = gl.every((x) => x.done);
      G.goalMsg = ok ? 'Auftrag erfüllt!' : `Auftrag: ${gl.filter((x) => x.done).length} von ${gl.length} Zielen erreicht.`;
      if (ok) { rewards.task({ solved: true, firstTry: true }); toast('Auftrag erfüllt', 'Du hast alle Ziele der Themenpartie erreicht.'); }
    }
    if (o === 'sieg') {
      G.points = rewards.game(G.level, o, G.id);
      celebrate($('#play-board').parentElement, { big: true, enabled: settings.effects });
    }
  }
  const goalState = () => (G.goals ? evalGoals(G.goals, { startFen: G.startFen, moves: G.chess.history(), color: G.color, outcome: outcome() }) : []);
  // Beendete Partie als Datensatz (auch für die Nachanalyse)
  function gameRecord() {
    return { id: G.id, date: G.id, startFen: G.startFen, moves: G.chess.history(), color: G.color, level: G.level, result: G.result, reason: G.reason, outcome: outcome(), ...(G.clock ? { tc: G.clock.tc } : {}), ...(G.preset ? { preset: G.preset } : {}), ...(G.task ? { task: G.task } : {}), ...(G.goals ? { goals: G.goals } : {}) };
  }
  function unrecord() {
    store.set('lenso.games', store.get('lenso.games', []).filter((g) => g.id !== G.id));
    // Zurückgenommene Partie: Anpassung rückgängig machen, solange seither keine andere Partie zählte
    const last = adapt.log[adapt.log.length - 1];
    if (G.adaptPrev && last && last.id === G.id) { adapt = G.adaptPrev; saveAdapt(); }
    G.adaptPrev = null; G.adaptMsg = '';
  }

  async function maybeEngineMove() {
    if (G.result || G.chess.turn() === G.color) return;
    const game = G; const token = ++game.token;
    game.thinking = true;
    renderGame(false);
    const level = levelById(game.level);
    const fen = game.chess.fen();
    const t0 = performance.now();
    let uci = null;
    try { uci = await engine.bestMove(fen, level); } catch (err) { console.error(err); }
    const wait = level.minTime - (performance.now() - t0);
    if (wait > 0) await sleep(wait);
    if (game !== G || token !== game.token || game.chess.fen() !== fen) return;
    game.thinking = false;
    let moved = false;
    if (uci) { try { game.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); moved = true; } catch (_) { /* unten */ } }
    if (!moved) {
      const legal = game.chess.moves({ verbose: true });
      if (legal.length) game.chess.move(legal[Math.floor(Math.random() * legal.length)]);
    }
    afterMove();
    const last = game.chess.history({ verbose: true }).pop();
    if ((settings.trainer === 'aktiv' || settings.trainer === 'rueckmeldung') && last && !game.result) trainer.watchComputer({ prevFen: fen, fen: game.chess.fen(), san: germanSan(last.san), color: game.color });
  }

  const ownMovesAfterPreset = () => G.chess.history({ verbose: true }).slice(G.preset || 0).filter((m) => m.color === G.color).length;
  function takeBack() {
    const base = G.preset || 0; // vorgegebene Eröffnungszüge bleiben stehen
    if (!ownMovesAfterPreset() && !G.result) return;
    G.token++; G.thinking = false; engine.stop();
    trainer.reset(); G.hintMarks = null; G.checking = false; G.moveSeq = (G.moveSeq || 0) + 1; if (trChoice) trChoice('keep');
    if (G.result) { unrecord(); }
    if (G.reason === 'Aufgegeben') { G.result = null; G.reason = ''; saveGame(); renderGame(false); return; }
    G.result = null; G.reason = '';
    if (G.chess.history().length > base && G.chess.turn() === G.color) G.chess.undo();
    if (G.chess.history().length > base && G.chess.turn() !== G.color) G.chess.undo();
    if (G.clock) { clockSettle(); G.clock.run = G.chess.history().length > base ? G.chess.turn() : null; G.clock.since = G.clock.run ? Date.now() : 0; G.clock.paused = false; }
    G.viewPly = null;
    saveGame();
    renderGame(false);
    maybeEngineMove();
  }

  function resign() {
    if (G.result) return;
    G.token++; G.thinking = false; engine.stop();
    G.result = G.color === 'w' ? '0-1' : '1-0';
    G.reason = 'Aufgegeben';
    clockStop(); recordResult(); saveGame(); renderGame(false);
  }

  function goto(ply) {
    const n = G.chess.history().length;
    ply = Math.max(0, Math.min(n, ply));
    G.viewPly = ply === n ? null : ply;
    renderGame(true);
  }

  function kingInCheck(fen) {
    const c = new Chess(fen);
    if (!c.inCheck()) return null;
    return c.findPiece({ type: 'k', color: c.turn() })[0] || null;
  }

  function statusText() {
    if (G.viewPly !== null) return { t: `Ansicht nach ${G.viewPly} Halbzügen. Mit » zurück zur Partie.`, c: '' };
    if (G.result) {
      const o = outcome();
      const map = {
        Schachmatt: o === 'sieg' ? 'Schachmatt – du hast gewonnen.' : 'Schachmatt – der Computer hat gewonnen.',
        Aufgegeben: 'Du hast aufgegeben.',
        Patt: 'Patt – die Partie endet remis.',
        'Ungenügendes Material': 'Remis – keine Seite kann mehr mattsetzen.',
        'Dreifache Stellungswiederholung': 'Remis durch dreifache Stellungswiederholung.',
        '50-Züge-Regel': 'Remis nach der 50-Züge-Regel.',
      };
      const bonus = o === 'sieg' && G.points ? ` +${G.points} Punkte.` : '';
      return { t: (map[G.reason] || G.result) + bonus + (G.goalMsg ? ' ' + G.goalMsg : '') + (G.adaptMsg ? ' ' + G.adaptMsg : ''), c: o === 'sieg' ? 'win' : o === 'niederlage' ? 'loss' : '' };
    }
    if (G.checking) return { t: 'Der Trainer prüft deinen Zug …', c: '' };
    if (G.thinking) return { t: 'Der Computer denkt …', c: '' };
    if (G.chess.turn() === G.color) return { t: G.chess.inCheck() ? 'Du bist am Zug – dein König steht im Schach.' : 'Du bist am Zug.', c: '' };
    return { t: 'Der Computer ist am Zug.', c: '' };
  }

  function renderGame(animate) {
    renderClock();
    const hist = G.chess.history({ verbose: true });
    const ply = G.viewPly === null ? hist.length : G.viewPly;
    const fen = ply === 0 ? G.startFen : hist[ply - 1].after;
    playBoard.setPosition(fen, { animate });
    const last = ply > 0 ? [hist[ply - 1].from, hist[ply - 1].to] : null;
    const hm = G.hintMarks && G.hintMarks.fen === fen && G.viewPly === null ? G.hintMarks : null;
    playBoard.setHighlights({ last, check: kingInCheck(fen), ...(hm ? { goods: [hm.from] } : {}) });
    if (hm && hm.to) { playBoard.setArrows([[hm.from, hm.to]]); G.hintArrow = true; } else if (G.hintArrow) { playBoard.setArrows([]); G.hintArrow = false; }
    playBoard.setInteractive(playersTurn());
    $('#btn-hint').disabled = !playersTurn();
    updateEval(fen, ply === hist.length ? G.chess : null);
    const lv = levelById(G.level);
    $('#who').textContent = `Du spielst ${G.color === 'w' ? 'Weiß' : 'Schwarz'} · Computer: Stufe ${lv.id} (${lv.name})`;
    const st = statusText();
    const sEl = $('#status');
    sEl.textContent = st.t; sEl.className = 'status ' + st.c;
    // Partieformular
    const startBlack = new Chess(G.startFen).turn() === 'b';
    const firstNo = Number(G.startFen.split(' ')[5]) || 1;
    const rows = [];
    let i = 0; let no = firstNo;
    if (startBlack && hist.length) { rows.push([no, null, 0]); i = 1; no++; }
    for (; i < hist.length; i += 2, no++) rows.push([no, i, i + 1 < hist.length ? i + 1 : null]);
    const cell = (idx) => idx === null ? '<td></td>' :
      `<td><button type="button" data-ply="${idx + 1}" class="${idx + 1 === ply && ply !== 0 ? 'cur' : ''}">${esc(germanSan(hist[idx].san))}</button></td>`;
    let html = rows.map(([n, a, b]) => `<tr><td>${n}.</td>${a === null ? '<td>…</td>' : cell(a)}${cell(b)}</tr>`).join('');
    if (G.result) html += `<tr class="res"><td colspan="3">${esc(G.result)}</td></tr>`;
    $('#sheet').innerHTML = html;
    $('#sheet-empty').hidden = hist.length > 0;
    $('#sheet-empty').textContent = new Chess(G.startFen).turn() === 'w' ? 'Noch keine Züge. Weiß beginnt.' : 'Noch keine Züge. Schwarz beginnt.';
    if (G.viewPly === null) { const w = $('#view-spielen .sheet-wrap'); w.scrollTop = w.scrollHeight; }
    else $('#sheet .cur')?.scrollIntoView({ block: 'nearest' });
    $('#btn-analyse').hidden = !G.result || !hist.length;
    $('#btn-undo').disabled = !hist.slice(G.preset || 0).some((m) => m.color === G.color) && !G.result;
    $('#game-task').hidden = !G.task;
    if (G.task) $('#game-task').innerHTML = `<b>Auftrag:</b> ${esc(G.task)}${goalsHtml(goalState(), esc)}`;
    $('#btn-resign').disabled = !!G.result || !hist.length;
  }

  // Bedienelemente der Partie
  $('#sheet').addEventListener('click', (e) => { const b = e.target.closest('button[data-ply]'); if (b) goto(Number(b.dataset.ply)); });
  document.querySelector('#view-spielen .navbtns').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-nav]'); if (!b) return;
    const n = G.chess.history().length; const cur = G.viewPly === null ? n : G.viewPly;
    goto({ first: 0, prev: cur - 1, next: cur + 1, last: n }[b.dataset.nav]);
  });
  $('#btn-undo').onclick = takeBack;
  $('#btn-resign').onclick = resign;
  $('#btn-flip').onclick = () => { playBoard.flip(); if (lastEval) showEval(lastEval.v, lastEval.depth, lastEval.pending); };
  const toggleEval = () => { settings.showEval = !settings.showEval; applySettings(); renderGame(false); };
  $('#eval-switch').onclick = toggleEval;
  document.addEventListener('keydown', (e) => {
    const typing = document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey;
    if (!typing && (e.key === 'b' || e.key === 'B')) {
      if (currentView === 'spielen') { toggleEval(); e.preventDefault(); return; }
      if (currentView === 'analyse' && analysis.P) { analysis.setBar(!analysis.showBar); e.preventDefault(); return; }
    }
    if (currentView === 'analyse' && analysis.P && !document.querySelector('dialog[open]') && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
      if (e.key === 'ArrowLeft') { analysis.go(analysis.ply - 1); e.preventDefault(); }
      if (e.key === 'ArrowRight') { analysis.go(analysis.ply + 1); e.preventDefault(); }
      return;
    }
    if (currentView !== 'spielen' || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const n = G.chess.history().length; const cur = G.viewPly === null ? n : G.viewPly;
    if (e.key === 'ArrowLeft') { goto(cur - 1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { goto(cur + 1); e.preventDefault(); }
  });

  // Dialog „Neue Partie“
  const dlgNew = $('#dlg-new');
  $('#level-list').insertAdjacentHTML('beforeend', LEVELS.map((l) =>
    `<label class="opt"><input type="radio" name="level" value="${l.id}"><span>Stufe ${l.id}: ${esc(l.name)}<small>${esc(l.note)}</small></span></label>`).join(''));
  const renderAdaptNote = () => {
    const f = $('#form-new'); const lv = Number(f.level.value);
    $('#adapt-note').textContent = !f.auto.checked ? 'Die Stufe bleibt, bis du sie hier änderst.'
      : lv !== adapt.level ? `Du wählst von Hand Stufe ${lv}; die Anpassung geht dann von Stufe ${lv} aus.`
      : adaptStatus(adapt);
  };
  $('#form-new').addEventListener('change', renderAdaptNote);
  // Stellungseditor (F110) und eigene Ausgangsstellung (F320)
  const newFenMsg = (t, bad) => { const m = $('#new-fen-msg'); m.textContent = t; m.className = `fine ${bad ? 'no' : ''}`; };
  const editor = new Editor($('#dlg-editor'), { onApply: (fen) => {
    const f = $('#form-new'); f.fen.value = fen; f.start.value = 'fen'; $('#start-fen').hidden = false;
    const r = checkFen(fen); newFenMsg(r.warn || 'Stellung aus dem Editor übernommen.');
  } });
  $('#btn-editor').onclick = () => { const v = $('#form-new').fen.value.trim(); editor.open(v || G.chess.fen()); };
  $('#form-new').addEventListener('change', (e) => {
    if (e.target.name === 'start') { $('#start-fen').hidden = e.target.value !== 'fen'; if (e.target.value === 'fen' && !$('#form-new').fen.value) $('#form-new').fen.value = G.chess.fen(); }
    if (e.target.name === 'fen') { const r = checkFen(e.target.value); newFenMsg(r.ok ? (r.warn || 'Stellung in Ordnung.') : r.error, !r.ok); }
  });
  $('#btn-new').onclick = () => {
    const f = $('#form-new');
    f.level.value = String(adapt.level);
    f.auto.checked = adapt.auto;
    f.color.value = G.color;
    f.clock.value = settings.clock || '';
    newFenMsg('');
    renderAdaptNote();
    dlgNew.showModal();
    f.querySelector(`input[name=level][value="${adapt.level}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  $('#form-new').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const lv = Number(f.level.value);
    if (lv !== adapt.level) { adapt.level = lv; adapt.wins = 0; adapt.losses = 0; }
    adapt.auto = f.auto.checked; saveAdapt();
    let fen = START;
    if (f.start.value === 'fen') {
      const r = checkFen(f.fen.value);
      if (!r.ok) { newFenMsg(r.error, true); f.fen.focus(); return; }
      fen = r.fen;
    }
    settings.clock = f.clock.value; store.set('lenso.settings', settings);
    dlgNew.close();
    newGame({ color: f.color.value, level: lv, fen, tc: f.clock.value });
  });

  // ---------- Lernen und Üben (Abschnitt 5) ----------
  const learn = new Learn({
    store, newBoard, rewards, settings,
    getEngine: getTrainEngine,
    startGame: ({ color, level, fen, task, goals }) => { newGame({ color, level: level === 'auto' || !level ? adapt.level : level, fen, task, goals }); location.hash = 'spielen'; },
    currentLevel: () => adapt.level,
  });
  learn.load();

  // ---------- Eröffnungen (Block D) ----------
  const openings = new Openings({
    store, newBoard, rewards, settings,
    startGame: ({ color, moves, task }) => { newGame({ color, level: adapt.level, moves, task }); location.hash = 'spielen'; },
    openLesson: (id) => learn.openLesson(id),
    onLeave: () => learn.showOverview(),
    lessonTitle: (id) => (learn.index || []).find((x) => x.id === id)?.title || null,
  });
  learn.openings = openings;
  // Eröffnungssuche in Block D (F295); ihre Daten dienen auch dem Theorieabgleich nach der Partie (F294)
  const opsearch = new OpSearch({ openings, newBoard, startGame: ({ color, moves, task }) => { newGame({ color, level: adapt.level, moves, task }); location.hash = 'spielen'; } });
  openings.search = opsearch; learn.opsearch = opsearch;
  opsearch.mount(document.querySelector('#blocks .op-search-slot'));
  opsearch.onLoad = () => { analysis.theoryFor = null; if (analysis.P) analysis.renderOpening(); };
  openings.load().then(() => {
    learn.renderOverview();
    if (currentView === 'ueben') renderRepMode();
    analysis.theoryFor = null;
    if (analysis.P) analysis.renderOpening();
  });
  // Karte „Repertoire-Training“ in Üben (F292)
  function renderRepMode() {
    const el = $('#rep-mode-state'); if (!el) return;
    if (!openings.ready()) { el.innerHTML = '<p class="soon">wird geladen …</p>'; return; }
    const d = openings.dueSummary();
    if (!d.ids.length) {
      el.innerHTML = '<p class="soon">Lege zuerst in Lernen → Block D eine Eröffnung als Hauptrepertoire fest.</p><button class="btn" type="button" data-rep-open>Zu den Eröffnungen</button>';
      return;
    }
    const names = d.ids.map((id) => openings.data[id].title).join(', ');
    el.innerHTML = `<p class="soon">${esc(STATUS.haupt)}: ${esc(names)}</p><p>${d.due ? `<b>${d.due} ${d.due === 1 ? 'Zug' : 'Züge'} fällig</b>` : 'Keine Wiederholung fällig'}${d.fresh ? ` · ${d.fresh} neue Züge` : ''}</p>` +
      (d.due || d.fresh ? '<button class="btn primary" type="button" data-rep-start>Training starten</button>' : '');
  }
  $('#rep-mode').addEventListener('click', (e) => {
    if (e.target.closest('[data-rep-start]')) { location.hash = 'lernen'; openings.startGlobalDrill(); }
    if (e.target.closest('[data-rep-open]')) { location.hash = 'lernen'; learn.showOverview(); setTimeout(() => document.querySelector('[data-opening]')?.scrollIntoView({ block: 'center' }), 50); }
  });

  // ---------- Nachanalyse (Abschnitt 6.3) ----------
  const analysis = new Analysis({ store, newBoard, getEngine: getAnEngine, claudeOn: () => settings.claude });
  analysis.theory = (game) => openings.theoryHtml(game);
  analysis.onLesson = (id) => { location.hash = 'lernen'; learn.openLesson(id); };
  function openAnalysis(game, from) {
    analysis.from = from;
    analysis.open(game);
    location.hash = 'analyse';
    window.scrollTo(0, 0);
  }
  $('#btn-analyse').onclick = () => openAnalysis(gameRecord(), 'spielen');
  $('#an-back').onclick = () => { location.hash = analysis.from || 'spielen'; };

  // ---------- Fortschritt ----------
  function renderProgress() {
    // Rang und Punkte
    const st = rewards.s; const rk = rewards.rank();
    const span = rk.next ? rk.next.min - rk.min : 1; const into = rk.next ? st.points - rk.min : 1;
    const ladder = TIERS.map((t, ti) => `<div class="ladder-row"><span class="tier-name" style="color:${t.color}">${t.name}</span>${RANKS.slice(ti * 6, ti * 6 + 6).map((r, k) => {
      const idx = ti * 6 + k; const cls = idx < rk.index ? 'done' : idx === rk.index ? 'cur' : '';
      return `<span class="rung ${cls}" title="${esc(r.name)} ab ${r.min.toLocaleString('de-DE')} Punkten" style="--tc:${t.color}"><img src="pieces/w${r.piece}.svg" alt="${esc(r.name)}"></span>`;
    }).join('')}</div>`).join('');
    $('#rank-card').innerHTML = `<div class="rank-badge" style="--tc:${rk.tier.color}"><img src="pieces/w${rk.piece}.svg" alt=""><span>${esc(rk.tier.name)}</span></div>
      <div class="rank-text"><p class="kicker">Dein Rang · ${rk.index + 1} von ${RANKS.length}</p><p class="rank-name">${esc(rk.name)}</p>
      <div class="bar" aria-hidden="true"><span style="width:${Math.round((into / span) * 100)}%; background:${rk.tier.color}"></span></div>
      <p class="bar-note">${st.points.toLocaleString('de-DE')} Punkte${rk.next ? ` · noch ${(rk.next.min - st.points).toLocaleString('de-DE')} bis ${esc(rk.next.name)}` : ' · höchster Rang erreicht'}</p></div>
      <div class="ladder" aria-label="Alle Ränge">${ladder}</div>`;
    $('#reward-tiles').innerHTML = [[`Heute gelöst · Ziel ${DAILY_GOAL}`, rewards.todaySolved()], ['Tage in Folge', rewards.dayStreak()], ['Beste Serie', st.best], ['Aufgaben gelöst', st.solved]]
      .map(([l, v]) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`).join('');
    $('#badges').innerHTML = BADGES.map((b) => {
      const got = st.badges[b.id];
      return `<div class="badge ${got ? '' : 'off'}"><span class="medal" aria-hidden="true">${got ? '★' : '?'}</span><div><b>${esc(b.name)}</b><span>${esc(b.text)}${got ? ' · ' + new Date(got).toLocaleDateString('de-DE') : ''}</span></div></div>`;
    }).join('');
    // Lektionen
    const pr = learn.progress; const idx = learn.index || [];
    const done = idx.filter((x) => pr.lessons[x.id]);
    $('#lesson-table').innerHTML = done.length ? '<thead><tr><th>Lektion</th><th>Block</th><th>Sterne</th><th>Erster Versuch</th><th>Zuletzt</th></tr></thead><tbody>' +
      done.map((x) => { const p = pr.lessons[x.id]; return `<tr><td>${esc(x.title)}</td><td>${x.block}</td><td>${p.passed ? '★'.repeat(p.stars) + '☆'.repeat(3 - p.stars) : 'noch offen'}</td><td>${esc(p.score)}</td><td>${new Date(p.date).toLocaleDateString('de-DE')}</td></tr>`; }).join('') + '</tbody>' : '';
    $('#lesson-empty').hidden = done.length > 0;
    $('#lesson-empty').textContent = `Noch keine Lektion abgeschlossen. ${idx.length} Lektionen stehen bereit.`;
    // Diagnose
    const d = pr.diagnosis;
    $('#diag-summary').innerHTML = d && learn.diag ? `<p class="bar-note">Stand ${new Date(d.date).toLocaleDateString('de-DE')}</p><div class="bars">` +
      Object.entries(learn.diag.areas).map(([a, info]) => { const r = d.areas[a] || { correct: 0, total: 0 }; const pct = r.total ? Math.round((r.correct / r.total) * 100) : 0;
        return `<div class="bar-row"><div class="bar-label"><strong>${esc(info.name)}</strong><span>${r.correct} von ${r.total}</span></div><div class="bar"><span style="width:${pct}%" class="${pct < 75 ? 'weak' : ''}"></span></div></div>`; }).join('') + '</div>'
      : '<p class="empty">Noch kein Diagnosetest. <button class="linklike" type="button" data-diag-start>Jetzt starten</button></p>';
    // Taktik nach Motiv
    const ts = pr.train.stats || {}; const keys = Object.keys(ts).sort((a, b) => ts[b].n - ts[a].n);
    $('#theme-table').innerHTML = keys.length ? '<thead><tr><th>Motiv</th><th class="num">Aufgaben</th><th class="num">Erster Versuch</th><th class="num">Quote</th></tr></thead><tbody>' +
      keys.map((k) => `<tr><td>${esc(THEME_DE[k] || k)}</td><td class="num">${ts[k].n}</td><td class="num">${ts[k].ok}</td><td class="num">${Math.round((ts[k].ok / ts[k].n) * 100)} %</td></tr>`).join('') + '</tbody>' : '';
    $('#theme-empty').hidden = keys.length > 0;
    // Partien
    const games = store.get('lenso.games', []);
    const count = (o, arr = games) => arr.filter((g) => g.outcome === o).length;
    $('#tiles').innerHTML = [['Partien', games.length], ['Siege', count('sieg')], ['Remis', count('remis')], ['Niederlagen', count('niederlage')]]
      .map(([l, v]) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`).join('');
    $('#by-level').innerHTML = '<thead><tr><th>Stufe</th><th class="num">Partien</th><th class="num">Siege</th><th class="num">Remis</th><th class="num">Niederlagen</th></tr></thead><tbody>' +
      LEVELS.filter((l) => l.id === adapt.level || games.some((g) => g.level === l.id)).map((l) => { const a = games.filter((g) => g.level === l.id); return `<tr${l.id === adapt.level ? ' class="cur"' : ''}><td>${l.id} · ${esc(l.name)}${l.id === adapt.level ? ' <span class="chip">aktuell</span>' : ''}</td><td class="num">${a.length}</td><td class="num">${count('sieg', a)}</td><td class="num">${count('remis', a)}</td><td class="num">${count('niederlage', a)}</td></tr>`; }).join('') + '</tbody>';
    $('#adapt-line').textContent = `Aktuelle Stufe: ${adapt.level} (${levelById(adapt.level).name}). ` + adaptStatus(adapt);
    const label = { sieg: 'Sieg', remis: 'Remis', niederlage: 'Niederlage' };
    const nMoves = (g) => (Array.isArray(g.moves) ? Math.ceil(g.moves.length / 2) : g.moves);
    const acts = (g, src) => (Array.isArray(g.moves) && g.moves.length ? `<button class="btn small" type="button" data-analyse="${g.id}" data-src="${src}">Auswerten</button> <button class="btn small ghost" type="button" data-pgn="${g.id}" data-src="${src}">PGN</button>` : '–');
    const score = (g) => (g.score && g.score.me != null ? `<b>${fmtScore(g.score.me)}</b>` : '–');
    $('#recent').innerHTML = games.length ? '<thead><tr><th>Datum</th><th>Farbe</th><th>Stufe</th><th>Ergebnis</th><th>Grund</th><th class="num">Züge</th><th class="num" title="Spielbewertung 1 bis 10 aus der Auswertung">Bewertung</th><th>Partie</th></tr></thead><tbody>' +
      games.slice(0, 15).map((g) => `<tr><td data-l="Datum">${new Date(g.date).toLocaleDateString('de-DE')}</td><td data-l="Farbe">${g.color === 'w' ? 'Weiß' : 'Schwarz'}</td><td data-l="Stufe">${g.level}</td><td data-l="Ergebnis">${label[g.outcome] || '–'} (${esc(g.result)})</td><td data-l="Grund">${esc(g.reason)}</td><td class="num" data-l="Züge">${nMoves(g)}</td><td class="num" data-l="Bewertung">${score(g)}</td><td data-l="Partie">${acts(g, 'games')}</td></tr>`).join('') + '</tbody>' : '';
    $('#recent-empty').hidden = games.length > 0;
    const imps = store.get('lenso.imports', []);
    $('#imports').innerHTML = imps.length ? '<thead><tr><th>Partie</th><th>Farbe</th><th>Ergebnis</th><th class="num">Züge</th><th class="num">Bewertung</th><th></th></tr></thead><tbody>' +
      imps.map((g) => `<tr><td data-l="Partie">${esc(`${g.headers?.White || 'Weiß'} – ${g.headers?.Black || 'Schwarz'}`)}${g.headers?.Date && !/\?/.test(g.headers.Date) ? `<small class="op-sub">${esc(g.headers.Date.replace(/^(\d{4})\.(\d{2})\.(\d{2})$/, '$3.$2.$1'))}</small>` : ''}</td><td data-l="Farbe">${g.color === 'w' ? 'Weiß' : 'Schwarz'}</td><td data-l="Ergebnis">${label[g.outcome] || 'offen'} (${esc(g.result)})</td><td class="num" data-l="Züge">${nMoves(g)}</td><td class="num" data-l="Bewertung">${score(g)}</td><td data-l="">${acts(g, 'imports')} <button class="btn small ghost" type="button" data-del-import="${g.id}" aria-label="Partie entfernen">Entfernen</button></td></tr>`).join('') + '</tbody>' : '';
  }
  $('#view-fortschritt').addEventListener('click', (e) => {
    if (e.target.closest('[data-diag-start]')) { location.hash = 'lernen'; learn.startDiagnosis(); }
    const a = e.target.closest('[data-analyse]');
    if (a) { const g = store.get(a.dataset.src === 'imports' ? 'lenso.imports' : 'lenso.games', []).find((x) => String(x.id) === a.dataset.analyse); if (g) openAnalysis(g, 'fortschritt'); }
    const pg = e.target.closest('[data-pgn]');
    if (pg) { const g = store.get(pg.dataset.src === 'imports' ? 'lenso.imports' : 'lenso.games', []).find((x) => String(x.id) === pg.dataset.pgn); if (g) showPgn(g); }
    const del = e.target.closest('[data-del-import]');
    if (del) { store.set('lenso.imports', store.get('lenso.imports', []).filter((x) => String(x.id) !== del.dataset.delImport)); renderProgress(); }
    if (e.target.closest('#btn-pgn-import')) openImport();
  });

  // ---------- PGN (F330, D030): Export mit Bewertungen, Import eigener Partien ----------
  // Urteile je Zug aus einer gespeicherten Auswertung (wie in der Auswertungsansicht)
  function pgnInfo(game) {
    const rec = (store.get('lenso.analysis', {}) || {})[game.id];
    if (!rec || !rec.done || rec.key !== `${game.startFen}|${game.moves.join(' ')}`) return null;
    const P = gamePositions(game);
    return (k) => {
      const m = P.moves[k - 1]; const prev = rec.vals[k - 1]; const next = rec.vals[k];
      if (!m || prev == null || next == null) return { ready: false };
      const best = rec.pv[k - 1]?.[0];
      return { ready: true, next, j: judge(prev, next, m.color), best, isBest: best === m.uci };
    };
  }
  let pgnCur = null;
  function showPgn(game) {
    const info = pgnInfo(game);
    pgnCur = { game, text: exportPgn(game, info) };
    $('#pgn-out').value = pgnCur.text;
    $('#pgn-out-note').textContent = info ? 'Mit Bewertungen von Stockfish und den Urteilen des Trainers als Kommentare.' : 'Ohne Bewertungen – werte die Partie zuerst aus, dann enthält die PGN auch Stockfish-Bewertungen und Trainerkommentare.';
    $('#pgn-out-msg').textContent = '';
    $('#dlg-pgn-out').showModal();
  }
  const pgnName = (g) => `LensoSchach-Partie-${new Date(g.date || g.id).toISOString().slice(0, 10)}.pgn`;
  $('#pgn-save').onclick = async () => { if (!pgnCur) return; const r = await saveFile(pgnName(pgnCur.game), pgnCur.text, 'application/x-chess-pgn'); $('#pgn-out-msg').textContent = r.msg; };
  $('#pgn-copy').onclick = async () => { if (!pgnCur) return; $('#pgn-out-msg').textContent = await copyText(pgnCur.text, $('#pgn-out')); };
  $('#an-pgn').onclick = () => { if (analysis.game) showPgn(analysis.game); };

  let pgnRead = [];
  const pgnMsg = (t, bad) => { const m = $('#pgn-in-msg'); m.textContent = t; m.className = `fine ${bad ? 'no' : ''}`; };
  function openImport() {
    $('#pgn-in').value = ''; pgnRead = []; $('#pgn-pick').hidden = true; $('#pgn-color-set').hidden = true; $('#pgn-import-go').disabled = true; pgnMsg('');
    $('#dlg-pgn-in').showModal();
  }
  function pgnPickColor() {
    const r = pgnRead[Number($('#pgn-game').value) || 0]; if (!r) return;
    const h = r.headers || {}; const nm = settings.pgnName;
    $('#pgn-white').textContent = `Weiß${h.White && h.White !== '?' ? ` (${h.White})` : ''}`;
    $('#pgn-black').textContent = `Schwarz${h.Black && h.Black !== '?' ? ` (${h.Black})` : ''}`;
    const guess = nm && h.Black === nm ? 'b' : nm && h.White === nm ? 'w' : settings.pgnColor || 'w';
    document.querySelector(`input[name=pgn-color][value="${guess}"]`).checked = true;
  }
  function pgnParse() {
    const parts = splitPgn($('#pgn-in').value);
    pgnRead = []; let firstErr = '';
    for (const p of parts.slice(0, 200)) { const r = readPgn(p); if (r.ok) pgnRead.push(r); else if (!firstErr) firstErr = r.error; }
    $('#pgn-import-go').disabled = !pgnRead.length;
    $('#pgn-color-set').hidden = !pgnRead.length;
    $('#pgn-pick').hidden = pgnRead.length < 2;
    $('#pgn-game').innerHTML = pgnRead.map((r, i) => `<option value="${i}">${esc(describePgn(r))}</option>`).join('');
    if (!parts.length) { pgnMsg(''); return; }
    if (!pgnRead.length) { pgnMsg(firstErr || 'Keine Partie gefunden.', true); return; }
    pgnMsg(pgnRead.length === 1 ? `Gelesen: ${describePgn(pgnRead[0])}.` : `${pgnRead.length} Partien gelesen${firstErr ? ' (fehlerhafte übersprungen)' : ''}. Wähle eine aus.`);
    pgnPickColor();
  }
  $('#pgn-in').addEventListener('input', () => { clearTimeout(pgnParse.t); pgnParse.t = setTimeout(pgnParse, 250); });
  $('#pgn-game').addEventListener('change', pgnPickColor);
  $('#pgn-file-btn').onclick = () => $('#pgn-file').click();
  $('#pgn-file').onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    if (f.size > 5e6) { pgnMsg('Die Datei ist zu groß (höchstens 5 MB).', true); return; }
    $('#pgn-in').value = await f.text(); pgnParse();
  };
  $('#pgn-import-go').onclick = () => {
    const r = pgnRead[Number($('#pgn-game').value) || 0]; if (!r) return;
    const color = document.querySelector('input[name=pgn-color]:checked').value;
    const h = r.headers || {};
    settings.pgnColor = color; settings.pgnName = (color === 'w' ? h.White : h.Black) || ''; store.set('lenso.settings', settings);
    const keep = Object.fromEntries(['Event', 'Site', 'Date', 'White', 'Black', 'WhiteElo', 'BlackElo', 'TimeControl', 'Termination'].filter((k) => h[k] && h[k] !== '?').map((k) => [k, String(h[k]).slice(0, 80)]));
    const d = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(h.Date || '');
    const outcomeOf = (res) => (res === '½-½' ? 'remis' : res === '1-0' || res === '0-1' ? ((res === '1-0') === (color === 'w') ? 'sieg' : 'niederlage') : null);
    const game = { id: Date.now(), date: d ? new Date(`${d[1]}-${d[2]}-${d[3]}T12:00:00`).getTime() : Date.now(), startFen: r.startFen, moves: r.moves, color, level: null,
      result: r.result, reason: r.reason || (h.Termination && !/normal/i.test(h.Termination) ? String(h.Termination).slice(0, 60) : ''), outcome: outcomeOf(r.result), source: 'pgn', headers: keep };
    store.set('lenso.imports', [game, ...store.get('lenso.imports', [])].slice(0, 30));
    $('#dlg-pgn-in').close();
    openAnalysis(game, 'fortschritt');
  };
  // Spielbewertung nach der Auswertung im Partiedatensatz festhalten (Fortschritt → Bewertung)
  analysis.onScore = (id, sc) => {
    for (const key of ['lenso.games', 'lenso.imports']) {
      const list = store.get(key, []); const g = list.find((x) => x.id === id);
      if (g && (!g.score || g.score.me !== sc.me || g.score.opp !== sc.opp)) { g.score = sc; store.set(key, list); }
    }
  };

  // ---------- Navigation über den Hash ----------
  const VIEWS = ['lernen', 'ueben', 'spielen', 'fortschritt', 'analyse'];
  function route() {
    const h = location.hash.slice(1);
    currentView = VIEWS.includes(h) ? h : 'spielen';
    if (currentView === 'analyse' && !analysis.P) {
      const g = store.get('lenso.analysis.open', null);
      if (g) analysis.open(g); else { location.hash = 'spielen'; return; }
    }
    document.querySelectorAll('main > .view').forEach((s) => { s.hidden = s.dataset.view !== currentView; });
    document.querySelectorAll('.nav a').forEach((a) => { if (a.dataset.view === currentView) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (currentView === 'fortschritt') renderProgress();
    if (currentView === 'ueben') { learn.enterTrain(); renderRepMode(); }
    if (G) clockPause(currentView !== 'spielen' || document.visibilityState === 'hidden');
  }
  window.addEventListener('hashchange', route);

  // ---------- Einstellungen und Lizenzen ----------
  const dlgSet = $('#dlg-settings');
  const fSet = $('#form-settings');
  $('#open-settings').onclick = () => {
    fSet.design.value = settings.design;
    fSet.showLegal.checked = settings.showLegal;
    fSet.coords.checked = settings.coords;
    fSet.animate.checked = settings.animate;
    fSet.effects.checked = settings.effects; fSet.claude.checked = settings.claude;
    fSet.showEval.checked = settings.showEval;
    fSet.sound.checked = settings.sound; fSet.soundMoves.checked = settings.soundMoves; fSet.soundFx.checked = settings.soundFx;
    fSet.volume.value = Math.round(settings.volume * 100);
    fSet.boardColors.value = settings.boardColors; fSet.sqLight.value = settings.sqLight; fSet.sqDark.value = settings.sqDark;
    dlgSet.showModal();
  };
  fSet.addEventListener('change', () => {
    settings.design = fSet.design.value;
    settings.showLegal = fSet.showLegal.checked;
    settings.coords = fSet.coords.checked;
    settings.animate = fSet.animate.checked;
    settings.effects = fSet.effects.checked; settings.claude = fSet.claude.checked;
    settings.showEval = fSet.showEval.checked;
    settings.sound = fSet.sound.checked; settings.soundMoves = fSet.soundMoves.checked; settings.soundFx = fSet.soundFx.checked;
    settings.volume = Number(fSet.volume.value) / 100;
    settings.boardColors = fSet.boardColors.value; settings.sqLight = fSet.sqLight.value; settings.sqDark = fSet.sqDark.value;
    applySettings();
    renderGame(false);
  });
  fSet.addEventListener('submit', (e) => e.preventDefault());
  for (const n of ['sqLight', 'sqDark']) fSet[n].addEventListener('input', () => { fSet.boardColors.value = 'eigene'; fSet.dispatchEvent(new Event('change')); });
  $('#sound-test').onclick = () => { playMove({ san: 'Sf3', flags: 'n' }); setTimeout(() => play('good'), 350); };
  $('#sound-toggle').onclick = () => { settings.sound = !settings.sound; applySettings(); if (settings.sound) playMove({ san: 'e4', flags: 'b' }); };
  $('#show-licenses').onclick = () => $('#dlg-licenses').showModal();
  setupBackup();

  // ---------- Begriffslexikon (F280) ----------
  const dlgLex = $('#dlg-lexikon');
  const openLexicon = (id = null) => { $('#lex-q').value = ''; if (!dlgLex.open) dlgLex.showModal(); renderLexicon($('#lex-list'), '', id); };
  $('#btn-lexikon').onclick = () => openLexicon();
  $('#lex-q').addEventListener('input', () => renderLexicon($('#lex-list'), $('#lex-q').value));
  $('#lex-list').addEventListener('click', (e) => { const b = e.target.closest('[data-lex-lesson]'); if (b) { dlgLex.close(); location.hash = 'lernen'; learn.openLesson(b.dataset.lexLesson); } });
  setupGlossary({ roots: ['#lesson-body', '#trainer-msg', '#an-comment', '#opening', '#train-feedback', '#train-task'].map((s) => $(s)), onOpen: openLexicon });

  // ---------- Speicherstatus (D020) ----------
  const rel = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'gerade eben' : m === 1 ? 'vor 1 Minute' : m < 60 ? `vor ${m} Minuten` : `um ${new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`; };
  const renderSync = (st = syncStatus()) => {
    const txt = st.mode === 'db'
      ? (st.error || `Gespeichert in deiner privaten Datenbank in Claude${st.last ? `, zuletzt abgeglichen ${rel(st.last)}` : ''}. Der Stand bleibt auch bei geleertem Browserspeicher und auf anderen Rechnern erhalten.`)
      : 'Gespeichert im Browser dieses Geräts. Übertrage den Stand bei Bedarf mit der Sicherungsdatei.';
    for (const id of ['#sync-status', '#sync-status-2']) { const el = $(id); if (el) el.textContent = txt; }
    const ban = $('#sync-banner');
    if (ban) ban.hidden = !st.pending;
  };
  onSyncStatus(renderSync); renderSync();
  setInterval(() => renderSync(), 60000);
  $('#sync-load')?.addEventListener('click', () => { if (applyPending()) location.reload(); });
  $('#sync-dismiss')?.addEventListener('click', () => { $('#sync-banner').hidden = true; });
  document.querySelectorAll('dialog [data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });

  // ---------- Desktop-App (Abschnitt 3) ----------
  function drawIcon() {
    return new Promise((resolve, reject) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const x = cv.getContext('2d');
      const light = settings.design === 'modern' ? '#e4ece9' : '#ecd3a8';
      const dark = settings.design === 'modern' ? '#5f8f88' : '#a6713d';
      for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) { x.fillStyle = (r + c) % 2 ? dark : light; x.fillRect(c * 128, r * 128, 128, 128); }
      const img = new Image();
      img.onload = () => { x.drawImage(img, 24, 24, 208, 208); resolve(cv.toDataURL('image/png')); };
      img.onerror = reject;
      img.src = 'pieces/wN.svg';
    });
  }
  async function setupDesktop() {
    if (!window.claude?.use) return;
    let d = null;
    try { d = await window.claude.use('desktop'); } catch (_) { return; }
    if (!d) return;
    if (d.app?.dock) { drawIcon().then((u) => d.app.dock.setIcon(u)).catch(console.error); return; }
    const btn = $('#install');
    const offer = (state) => {
      if (state === 'cancelled' || state === 'opened') return;
      const canOpen = state === 'installed' && d.install?.open;
      if (canOpen || state === 'available') {
        btn.hidden = false;
        btn.textContent = canOpen ? 'App öffnen' : 'Als App installieren';
        btn.onclick = () => d.install[canOpen ? 'open' : 'request']().then(offer, console.error);
      } else btn.hidden = true;
    };
    try { offer(await d.install?.state()); } catch (_) { /* nicht verfügbar */ }
  }

  // ---------- Start ----------
  const saved = store.get('lenso.game', null);
  G = saved ? makeGame({ ...saved, fen: saved.startFen || START }) : makeGame({});
  playBoard.setOrientation(G.color);
  renderGame(false);
  maybeEngineMove();
  route();
  renderDaily(false);
  setupDesktop();
}
