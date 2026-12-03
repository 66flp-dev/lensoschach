// LensoSchach – Stärkestufen des Computers (F310)
// Alle zehn Stufen lassen Stockfish mehrere Kandidatenzüge in begrenzter Tiefe berechnen und
// wählen gezielt einen schwächeren aus ('pick'). Stockfish' eigene Begrenzung über
// UCI_LimitStrength/UCI_Elo ist dafür ungeeignet: Sie reicht nur bis UCI_Elo 1320 hinab, und
// in Test T3 verlor UCI_Elo 1700 (700 ms je Zug) 1:9 gegen eine mittlere eigene Stufe – die
// Elo-Angabe von Stockfish passt bei kurzer Bedenkzeit nicht zu menschlichen Wertungszahlen.
// Die Reihenfolge der Stufen ist durch Partien benachbarter Stufen geprüft (Test T3);
// eine Zuordnung zu Wertungszahlen menschlicher Spieler ist nicht geprüft.
// Stellgrößen: depth = Suchtiefe, multipv = Zahl der Kandidaten, keep = erlaubter Abstand zum
// besten Zug im Normalfall (Centipawns), slip = Anteil der Ausrutscher, slipMax = Abstand dabei.

export const LEVELS = [
  { id: 1, kind: 'pick', name: 'Erste Schritte', note: 'übersieht oft Drohungen und stellt Figuren ein', multipv: 10, depth: 5, keep: 280, slip: 0.3, slipMax: 700 },
  { id: 2, kind: 'pick', name: 'Anfänger', note: 'macht häufig grobe Fehler', multipv: 9, depth: 6, keep: 237, slip: 0.275, slipMax: 590 },
  { id: 3, kind: 'pick', name: 'Wiedereinstieg', note: 'entspricht der bisherigen Stufe 1', multipv: 8, depth: 7, keep: 200, slip: 0.25, slipMax: 500 },
  { id: 4, kind: 'pick', name: 'Gelegenheitsspieler', note: 'verliert noch oft Material', multipv: 7, depth: 7, keep: 173, slip: 0.2, slipMax: 447 },
  { id: 5, kind: 'pick', name: 'Hobbyspieler', note: 'spielt vernünftig, patzt aber regelmäßig', multipv: 7, depth: 8, keep: 150, slip: 0.16, slipMax: 400 },
  { id: 6, kind: 'pick', name: 'Fortgeschritten', note: 'macht noch regelmäßig Fehler', multipv: 6, depth: 8, keep: 122, slip: 0.135, slipMax: 346 },
  { id: 7, kind: 'pick', name: 'Erfahren', note: 'nutzt die meisten Fehler aus', multipv: 6, depth: 9, keep: 100, slip: 0.11, slipMax: 300 },
  { id: 8, kind: 'pick', name: 'Solide', note: 'nur noch gelegentlich grobe Fehler', multipv: 5, depth: 10, keep: 84, slip: 0.095, slipMax: 274 },
  { id: 9, kind: 'pick', name: 'Stark', note: 'entspricht der bisherigen Stufe 2', multipv: 5, depth: 10, keep: 70, slip: 0.08, slipMax: 250 },
  { id: 10, kind: 'pick', name: 'Vereinsspieler', note: 'spielt sehr genau, kaum grobe Fehler', multipv: 4, depth: 12, keep: 40, slip: 0.04, slipMax: 150 },
].map((l) => ({ minTime: 600, ...l }));

export const MAX_LEVEL = LEVELS.length;
export const levelById = (id) => LEVELS.find((l) => l.id === Number(id)) || LEVELS[0];

// Alte Skala (bis Version M3/1: Stufen 1–3) auf die neue Skala abbilden.
export const OLD_TO_NEW = { 1: 3, 2: 9, 3: 5 };

// UCI-Befehle für eine Stufe; der Aufrufer schickt danach "position …".
export function setupCommands(level) {
  if (level.kind === 'elo') {
    return [
      'setoption name MultiPV value 1',
      'setoption name Skill Level value 20',
      'setoption name UCI_LimitStrength value true',
      `setoption name UCI_Elo value ${level.elo}`,
    ];
  }
  return [
    'setoption name UCI_LimitStrength value false',
    'setoption name Skill Level value 20',
    `setoption name MultiPV value ${level.multipv}`,
  ];
}

export const goCommand = (level) =>
  level.kind === 'elo' ? `go movetime ${level.movetime}` : `go depth ${level.depth}`;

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
// Normalfall: Züge bis "keep" Centipawns schlechter als der beste, gewichtet nach Abstand.
// Mit Wahrscheinlichkeit "slip" ein Ausrutscher: dann bis "slipMax" schlechter.
export function pickMove(cands, level, rand = Math.random) {
  if (!cands.length) return null;
  const best = Math.max(...cands.map((c) => c.score));
  if (level.kind === 'elo' || cands.length === 1) {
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

// ---------- Automatische Anpassung (F310) ----------
// Treppenverfahren: zwei Siege in Folge auf der aktuellen Stufe -> eine Stufe höher,
// zwei Niederlagen in Folge -> eine Stufe tiefer. Ein Remis setzt beide Serien zurück.
// Partien mit weniger als 5 eigenen Zügen zählen nicht (abgebrochene Partien).
// Wer von Hand eine andere Stufe wählt, setzt damit den Ausgangspunkt der Anpassung.
export const ADAPT_KEY = 'lenso.adapt';
export const MIN_OWN_MOVES = 5;

export function adaptDefaults() { return { auto: true, level: 3, wins: 0, losses: 0, log: [] }; }

export function adaptAfterGame(state, { level, outcome, ownMoves, id }) {
  const s = { ...adaptDefaults(), ...state, log: [...((state && state.log) || [])] };
  if (!outcome || ownMoves < MIN_OWN_MOVES) return { state: s, change: 0, counted: false };
  if (s.log.some((e) => e.id === id)) return { state: s, change: 0, counted: false };
  if (Number(level) !== s.level) { s.level = Number(level); s.wins = 0; s.losses = 0; }
  let change = 0;
  if (outcome === 'sieg') { s.wins++; s.losses = 0; }
  else if (outcome === 'niederlage') { s.losses++; s.wins = 0; }
  else { s.wins = 0; s.losses = 0; }
  if (s.auto) {
    if (s.wins >= 2 && s.level < MAX_LEVEL) { s.level++; change = 1; s.wins = 0; }
    else if (s.losses >= 2 && s.level > 1) { s.level--; change = -1; s.losses = 0; }
  }
  s.log = [...s.log, { id, level: Number(level), outcome }].slice(-30);
  return { state: s, change, counted: true };
}

// Text für die Anzeige des Fortschritts der Anpassung
export function adaptStatus(s) {
  if (!s.auto) return `Automatische Anpassung aus – du spielst auf Stufe ${s.level}.`;
  if (s.level >= MAX_LEVEL && s.losses === 0) return 'Höchste Stufe erreicht.';
  if (s.wins === 1) return s.level < MAX_LEVEL ? `Noch ein Sieg auf Stufe ${s.level}, dann geht es auf Stufe ${s.level + 1}.` : 'Höchste Stufe erreicht.';
  if (s.losses === 1) return s.level > 1 ? `Nach einer weiteren Niederlage geht es auf Stufe ${s.level - 1} zurück.` : 'Du spielst auf der niedrigsten Stufe.';
  return `Zwei Siege in Folge bringen dich auf Stufe ${Math.min(MAX_LEVEL, s.level + 1)}.`;
}
