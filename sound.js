// LensoSchach – Klänge, vollständig im Browser erzeugt (Web Audio, keine Klangdateien)
// Zuggeräusch: hölzernes „Tock“ aus gedämpften Eigenschwingungen und kurzem Anschlag.
// Effekte: Marimba-artige Töne für gute und schwache Züge, Sieg, Niederlage, Remis, Patt.

let ctx = null;
const buffers = new Map();
const opts = { on: true, moves: true, fx: true, volume: 0.7 };

export function configureSound(o) { Object.assign(opts, o); }

// Der Audio-Kontext darf erst nach einer Nutzeraktion starten (Safari, Chrome)
export function unlockSound() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (_) { return; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}
if (typeof window !== 'undefined') ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlockSound, { capture: true, passive: true }));

// ---------- Klangsynthese ----------
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1; }

function knock(sr, { pitch = 1, seed = 7, hard = 1 } = {}) {
  const dur = 0.16; const n = Math.floor(sr * dur); const out = new Float32Array(n);
  // Eigenschwingungen einer Holzfigur auf Holzbrett: Frequenz, Stärke, Abklingzeit
  const modes = [[150, 0.45, 0.05], [460, 0.9, 0.032], [1040, 0.6, 0.02], [1870, 0.32, 0.011], [3100, 0.14 * hard, 0.006]];
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const t = i / sr; let s = 0;
    for (const [f, a, d] of modes) s += a * Math.exp(-t / d) * Math.sin(2 * Math.PI * f * pitch * t);
    s += 0.5 * hard * Math.exp(-t / 0.0022) * r(); // Anschlag
    out[i] = s;
  }
  // weiche Tiefpassfilterung (Filzunterseite) und Normierung
  let y = 0; for (let i = 0; i < n; i++) { y += 0.5 * (out[i] - y); out[i] = y; }
  return norm(fadeOut(out, sr), 0.9);
}
// sanftes Ausblenden der letzten 20 ms, damit kein Knacken entsteht
function fadeOut(a, sr, ms = 20) { const k = Math.min(a.length, Math.floor(sr * ms / 1000)); for (let i = 0; i < k; i++) a[a.length - 1 - i] *= i / k; return a; }
function mix(sr, parts, dur) {
  const out = new Float32Array(Math.floor(sr * dur));
  for (const [buf, at, gain = 1] of parts) {
    const o = Math.floor(at * sr);
    for (let i = 0; i < buf.length && o + i < out.length; i++) out[o + i] += buf[i] * gain;
  }
  return norm(out, 0.9);
}
function norm(a, peak) { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < a.length; i++) a[i] *= peak / m; return a; }
// Marimba-artiger Ton: Grundton, vierfacher Oberton (schnell abklingend), weicher Einschwingvorgang
function tone(sr, f, dur = 0.45, decay = 0.28) {
  const n = Math.floor(sr * dur); const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr; const env = Math.min(1, t / 0.004) * Math.exp(-t / decay);
    out[i] = env * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.exp(-t / 0.045) * Math.sin(2 * Math.PI * 4 * f * t) + 0.12 * Math.sin(2 * Math.PI * 2 * f * t));
  }
  return fadeOut(out, sr);
}
const N = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, B5: 987.77, C6: 1046.5, E6: 1318.5, G6: 1568, C7: 2093, A3: 220, G3: 196 };
function seq(sr, notes, step, dur = 0.5, gain = 0.8) { return mix(sr, notes.map((f, i) => [tone(sr, f, dur), i * step, gain]), (notes.length - 1) * step + dur); }

const MAKERS = {
  move: (sr) => knock(sr, { pitch: 1, seed: 11 }),
  move2: (sr) => knock(sr, { pitch: 1.06, seed: 23 }),
  capture: (sr) => mix(sr, [[knock(sr, { pitch: 1.12, seed: 5, hard: 1.4 }), 0, 0.75], [knock(sr, { pitch: 0.94, seed: 31, hard: 1.2 }), 0.05, 1]], 0.24),
  castle: (sr) => mix(sr, [[knock(sr, { pitch: 1, seed: 13 }), 0, 1], [knock(sr, { pitch: 1.08, seed: 17 }), 0.13, 0.85]], 0.32),
  check: (sr) => mix(sr, [[knock(sr, { pitch: 1, seed: 19, hard: 1.3 }), 0, 1], [tone(sr, N.A5, 0.25, 0.08), 0.02, 0.18]], 0.3),
  best: (sr) => seq(sr, [N.E5, N.G5, N.B5], 0.07, 0.4, 0.6),
  good: (sr) => seq(sr, [N.E5, N.B5], 0.08, 0.4, 0.55),
  ungenau: (sr) => seq(sr, [N.G4], 0.1, 0.35, 0.5),
  fehler: (sr) => seq(sr, [N.E4, N.C4], 0.12, 0.45, 0.6),
  patzer: (sr) => seq(sr, [N.G4, N.E4, N.C4], 0.14, 0.55, 0.65),
  warn: (sr) => seq(sr, [N.A4, N.A4], 0.13, 0.3, 0.55),
  correct: (sr) => seq(sr, [N.C5, N.E5, N.G5], 0.06, 0.4, 0.6),
  wrong: (sr) => seq(sr, [N.A3], 0.1, 0.3, 0.6),
  win: (sr) => mix(sr, [[seq(sr, [N.C5, N.E5, N.G5, N.C6], 0.11, 0.6, 0.7), 0, 1], [tone(sr, N.C5, 1.2, 0.6), 0.44, 0.35], [tone(sr, N.E5, 1.2, 0.6), 0.44, 0.35], [tone(sr, N.G5, 1.2, 0.6), 0.44, 0.35]], 1.7),
  loss: (sr) => seq(sr, [N.A4, N.F4, N.D4], 0.22, 0.9, 0.6),
  draw: (sr) => seq(sr, [N.D5, N.A4], 0.25, 0.8, 0.6),
  patt: (sr) => seq(sr, [N.E5, N.E5, N.A4], 0.16, 0.6, 0.6),
  rankup: (sr) => seq(sr, [N.C6, N.E6, N.G6, N.C7], 0.06, 0.6, 0.45),
};
const KIND = { move: 'moves', move2: 'moves', capture: 'moves', castle: 'moves', check: 'moves' };

export function play(name, { gain = 1 } = {}) {
  if (!opts.on || !ctx || !MAKERS[name]) return;
  if ((KIND[name] === 'moves' && !opts.moves) || (!KIND[name] && !opts.fx)) return;
  if (ctx.state === 'suspended') { ctx.resume().catch(() => {}); }
  let b = buffers.get(name);
  if (!b) {
    const data = MAKERS[name](ctx.sampleRate);
    b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel(data, 0);
    buffers.set(name, b);
  }
  const src = ctx.createBufferSource(); src.buffer = b;
  if (KIND[name] === 'moves') src.playbackRate.value = 0.96 + Math.random() * 0.08; // jedes Setzen klingt etwas anders
  const g = ctx.createGain(); g.gain.value = opts.volume * gain;
  src.connect(g).connect(ctx.destination);
  src.start();
}

// Zuggeräusch passend zum Zug (chess.js-Zug oder SAN)
export function playMove(m) {
  if (!m) return;
  const san = typeof m === 'string' ? m : m.san || '';
  const flags = typeof m === 'string' ? '' : m.flags || '';
  if (/#/.test(san)) return play('check');
  if (/[kq]/.test(flags) || /^O-O|^0-0/.test(san)) return play('castle');
  if (/x/.test(san) || /[ce]/.test(flags)) return play('capture');
  if (/\+/.test(san)) return play('check');
  play(Math.random() < 0.5 ? 'move' : 'move2');
}

// Für Tests: Klang als Samples berechnen
export function renderForTest(name, sr = 44100) { return MAKERS[name](sr); }
