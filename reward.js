// LensoSchach – Motivation und Rückmeldung (Abschnitt 5.6)
// Lob, Abschlusseffekt, Serien, Tagesziel, Punkte mit Rang und Abzeichen.
// Punkte gibt es für Richtigkeit, nie für Tempo; eine gerissene Serie beginnt still neu.

const KEY = 'lenso.rewards';
export const DAILY_GOAL = 5;

// Ränge: vier Stufen (Bronze, Silber, Gold, Platin) mit je sechs Figurenrängen.
// Die Abstände wachsen je Rang um 17 % (erster Abstand 150 Punkte); Platin-König ab 31.750 Punkten.
export const TIERS = [
  { id: 'bronze', name: 'Bronze', color: '#b0703c' }, { id: 'silber', name: 'Silber', color: '#8f9aa5' },
  { id: 'gold', name: 'Gold', color: '#d4a017' }, { id: 'platin', name: 'Platin', color: '#5fa9bf' },
];
const PIECES = [['Bauer', 'P'], ['Springer', 'N'], ['Läufer', 'B'], ['Turm', 'R'], ['Dame', 'Q'], ['König', 'K']];
const MINS = [0, 150, 350, 550, 750, 1050, 1400, 1750, 2200, 2750, 3350, 4100, 4900, 5900, 7050, 8400, 10000, 11850, 14000, 16550, 19500, 22950, 27050, 31750];
export const RANKS = MINS.map((min, i) => {
  const t = TIERS[Math.floor(i / 6)]; const [pn, piece] = PIECES[i % 6];
  return { name: `${t.name}-${pn}`, tier: t, pieceName: pn, piece, min };
});

export const BADGES = [
  { id: 'erste-aufgabe', name: 'Erster Treffer', text: 'Die erste Aufgabe gelöst' },
  { id: 'serie-5', name: 'Fünferserie', text: '5 Aufgaben in Folge beim ersten Versuch' },
  { id: 'serie-10', name: 'Zehnerserie', text: '10 Aufgaben in Folge beim ersten Versuch' },
  { id: 'tagesziel', name: 'Tagesziel', text: `${DAILY_GOAL} Aufgaben an einem Tag gelöst` },
  { id: 'drei-tage', name: 'Dranbleiber', text: '3 Tage in Folge geübt' },
  { id: 'sieben-tage', name: 'Wochenserie', text: '7 Tage in Folge geübt' },
  { id: 'taktiker-25', name: 'Taktiker', text: '25 Aufgaben gelöst' },
  { id: 'taktiker-100', name: 'Taktikkenner', text: '100 Aufgaben gelöst' },
  { id: 'erste-lektion', name: 'Erste Lektion', text: 'Eine Lektion bestanden' },
  { id: 'drei-sterne', name: 'Drei Sterne', text: 'Eine Lektion fehlerfrei abgeschlossen' },
  { id: 'diagnose', name: 'Standort bestimmt', text: 'Den Diagnosetest abgeschlossen' },
  { id: 'sieg-1', name: 'Erster Sieg', text: 'Den Computer zum ersten Mal besiegt' },
  { id: 'sieg-2', name: 'Aufsteiger', text: 'Stufe 5 oder höher besiegt' },
  { id: 'sieg-3', name: 'Bezwinger', text: 'Stufe 8 oder höher besiegt' },
  { id: 'sieg-10', name: 'Meisterbezwinger', text: 'Stufe 10 besiegt' },
];

const PRAISE = ['Stark!', 'Genau gesehen!', 'Sauber gelöst!', 'Präzise!', 'Bravo!', 'Ausgezeichnet!', 'Volltreffer!', 'So geht das!', 'Klasse!'];
const PRAISE_LATE = ['Geschafft!', 'Gelöst – gut drangeblieben.', 'Richtig – beim nächsten Mal ohne Umweg.'];

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5);

export class Rewards {
  constructor(store, { onChange = () => {}, onBadge = () => {}, onRankUp = () => {} } = {}) {
    this.store = store; this.onChange = onChange; this.onBadge = onBadge; this.onRankUp = onRankUp;
    this.s = Object.assign({ points: 0, streak: 0, best: 0, solved: 0, day: { last: null, count: 0 }, today: { date: null, solved: 0 }, badges: {}, themes: {} }, store.get(KEY, {}));
    this.lastPraise = '';
    this.lastRank = this.rank().index;
  }
  save() {
    this.store.set(KEY, this.s);
    const r = this.rank();
    if (this.lastRank !== undefined && r.index > this.lastRank) this.onRankUp(r);
    this.lastRank = r.index;
    this.onChange(this.s);
  }

  rank(points = this.s.points) {
    let i = 0; while (i + 1 < RANKS.length && points >= RANKS[i + 1].min) i++;
    return { ...RANKS[i], next: RANKS[i + 1] || null, index: i };
  }
  todaySolved() { return this.s.today.date === today() ? this.s.today.solved : 0; }
  dayStreak() {
    const d = this.s.day; if (!d.last) return 0;
    return dayDiff(d.last, today()) <= 1 ? d.count : 0;
  }

  award(id) {
    if (this.s.badges[id]) return null;
    this.s.badges[id] = Date.now();
    const b = BADGES.find((x) => x.id === id);
    if (b) this.onBadge(b);
    return b;
  }

  praise(firstTry) {
    const pool = firstTry ? PRAISE : PRAISE_LATE;
    let p; do { p = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && p === this.lastPraise);
    this.lastPraise = p;
    return p;
  }

  // Eine Aufgabe ist beendet. Liefert einen Zusatz zum Lob (Serie, Tagesziel).
  task({ solved, firstTry, themes = [] }) {
    const extra = [];
    if (!solved) { this.s.streak = 0; this.save(); return { extra: '', points: 0 }; }
    const t = today();
    if (this.s.day.last !== t) {
      this.s.day = { last: t, count: this.s.day.last && dayDiff(this.s.day.last, t) === 1 ? this.s.day.count + 1 : 1 };
    }
    if (this.s.today.date !== t) this.s.today = { date: t, solved: 0 };
    this.s.today.solved++;
    this.s.solved++;
    const pts = firstTry ? 10 : 4;
    this.s.points += pts;
    for (const th of themes) this.s.themes[th] = (this.s.themes[th] || 0) + 1;
    if (firstTry) { this.s.streak++; this.s.best = Math.max(this.s.best, this.s.streak); } else this.s.streak = 0;
    if ([3, 5, 10, 15, 20].includes(this.s.streak)) extra.push(`${this.s.streak} in Folge!`);
    if (this.s.today.solved === DAILY_GOAL) extra.push('Tagesziel erreicht!');
    this.award('erste-aufgabe');
    if (this.s.streak >= 5) this.award('serie-5');
    if (this.s.streak >= 10) this.award('serie-10');
    if (this.s.today.solved >= DAILY_GOAL) this.award('tagesziel');
    if (this.dayStreak() >= 3) this.award('drei-tage');
    if (this.dayStreak() >= 7) this.award('sieben-tage');
    if (this.s.solved >= 25) this.award('taktiker-25');
    if (this.s.solved >= 100) this.award('taktiker-100');
    this.save();
    return { extra: extra.join(' '), points: pts };
  }

  lesson({ passed, stars }) {
    if (!passed) return 0;
    const pts = 50 + 10 * stars;
    this.s.points += pts;
    this.award('erste-lektion');
    if (stars === 3) this.award('drei-sterne');
    this.save();
    return pts;
  }
  diagnosis() { this.s.points += 30; this.award('diagnose'); this.save(); return 30; }
  bonus(pts) { this.s.points += pts; }
  // Sieg gegen den Computer; jede Partie zählt nur einmal (auch nach Zurücknehmen und erneutem Gewinnen)
  game(level, outcome, id) {
    if (outcome !== 'sieg') return 0;
    const won = this.s.won || (this.s.won = []);
    if (id && won.includes(id)) return 0;
    if (id) this.s.won = [...won, id].slice(-100);
    const pts = 10 * level;
    this.s.points += pts;
    this.award('sieg-1');
    if (level >= 5) this.award('sieg-2');
    if (level >= 8) this.award('sieg-3');
    if (level >= 10) this.award('sieg-10');
    this.save();
    return pts;
  }
}

// ---------- Abschlusseffekt ----------
export function celebrate(host, { big = false, enabled = true } = {}) {
  if (!host || !enabled) return;
  host.classList.remove('glow'); void host.offsetWidth; host.classList.add('glow');
  setTimeout(() => host.classList.remove('glow'), 1200);
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas');
  cv.className = 'confetti';
  host.appendChild(cv);
  const r = host.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const x = cv.getContext('2d'); x.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const colors = [css.getPropertyValue('--accent').trim() || '#2c4f86', '#f2b632', '#2f9e5b', css.getPropertyValue('--sq-dark').trim() || '#a6713d', '#e8553d'];
  const n = big ? 170 : 70;
  const parts = Array.from({ length: n }, () => ({
    x: r.width / 2 + (Math.random() - 0.5) * r.width * (big ? 0.6 : 0.25), y: r.height * (big ? 0.55 : 0.45),
    vx: (Math.random() - 0.5) * (big ? 11 : 7), vy: -Math.random() * (big ? 13 : 9) - 3,
    s: 4 + Math.random() * 5, a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3, c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const t0 = performance.now(); const dur = big ? 2200 : 1400;
  (function frame(now) {
    const k = (now - t0) / dur;
    x.clearRect(0, 0, r.width, r.height);
    for (const p of parts) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      x.save(); x.globalAlpha = Math.max(0, 1 - k * k); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c;
      x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore();
    }
    if (k < 1) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

// Sterne als SVG (1 bis 3)
export function starsSvg(n, size = 34) {
  const star = (fill, i) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" class="star ${fill ? 'on' : ''}" style="animation-delay:${i * 0.15}s"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z"/></svg>`;
  return `<span class="stars" role="img" aria-label="${n} von 3 Sternen">${[0, 1, 2].map((i) => star(i < n, i)).join('')}</span>`;
}
