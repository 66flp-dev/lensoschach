// LensoSchach – Stärkestufen des Computers (F310)
// Stockfish allein ist selbst mit UCI_Elo 1320 zu stark für Einsteiger.
// Die unteren Stufen lassen die Engine daher mehrere Kandidatenzüge berechnen
// und wählen gezielt einen schwächeren aus. Kalibrierung: Test T3.

export const LEVELS = [
  {
    id: 1, name: 'Einstieg', note: 'für den Wiedereinstieg',
    multipv: 8, depth: 7, keep: 200, slip: 0.25, slipMax: 500, minTime: 600,
  },
  {
    id: 2, name: 'Fortgeschritten', note: 'macht noch gelegentlich Fehler',
    multipv: 5, depth: 10, keep: 70, slip: 0.08, slipMax: 250, minTime: 600,
  },
  {
    id: 3, name: 'Stark', note: 'spielt solide, ohne grobe Fehler',
    limitElo: 1700, movetime: 700, minTime: 600,
  },
];

export const levelById = (id) => LEVELS.find((l) => l.id === Number(id)) || LEVELS[0];

// UCI-Befehle für eine Stufe; der Aufrufer schickt danach "position …".
export function setupCommands(level) {
  if (level.limitElo) {
    return [
      'setoption name MultiPV value 1',
      'setoption name UCI_LimitStrength value true',
      `setoption name UCI_Elo value ${level.limitElo}`,
    ];
  }
  return [
    'setoption name UCI_LimitStrength value false',
    'setoption name Skill Level value 20',
    `setoption name MultiPV value ${level.multipv}`,
  ];
}

export const goCommand = (level) =>
  level.limitElo ? `go movetime ${level.movetime}` : `go depth ${level.depth}`;

// Wandelt eine "info … multipv k score cp|mate n … pv m1 …"-Zeile um.
export function parseInfo(line) {
  if (!line.startsWith('info') || !line.includes(' pv ')) return null;
  const mpv = /multipv (\d+)/.exec(line);
  const cp = /score cp (-?\d+)/.exec(line);
  const mate = /score mate (-?\d+)/.exec(line);
  const pv = / pv (\S+)/.exec(line);
  if (!pv || (!cp && !mate)) return null;
  let score;
  if (cp) score = Number(cp[1]);
  else {
    const n = Number(mate[1]);
    score = n > 0 ? 100000 - n * 100 : -100000 - n * 100;
  }
  return { k: mpv ? Number(mpv[1]) : 1, move: pv[1], score };
}

// Wählt aus den Kandidaten (Bewertung aus Sicht des Ziehenden) einen Zug.
export function pickMove(cands, level, rand = Math.random) {
  if (!cands.length) return null;
  const best = Math.max(...cands.map((c) => c.score));
  if (level.limitElo || cands.length === 1) {
    return cands.reduce((a, b) => (b.score > a.score ? b : a)).move;
  }
  const slip = rand() < level.slip;
  const limit = slip ? level.slipMax : level.keep;
  const pool = cands.filter((c) => best - c.score <= limit);
  const tau = Math.max(20, limit / 2);
  const weights = pool.map((c) => Math.exp(-(best - c.score) / tau));
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i].move;
  }
  return pool[pool.length - 1].move;
}
