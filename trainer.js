// LensoSchach – Trainer in der Partie (Abschnitt 6.2 und 6.3)
// Stufen: aus | anfrage (Hinweisknopf mit drei Stufen) | rueckmeldung (zusätzlich Bewertung jedes eigenen Zuges
// direkt danach, mit besserem Zug, Motiv, verpasster Chance, Eröffnungstipp und Lektionslink; ohne Warnung)
// | aktiv (wie rueckmeldung, zusätzlich Rückfrage vor einem Patzer).

export const LEVELS = {
  aus: 'Keine Hinweise während der Partie.',
  anfrage: 'Hilfe nur über den Knopf „Hinweis“: erst das Thema, dann die Figur, dann der Zug.',
  rueckmeldung: 'Nach jedem deiner Züge sagt der Trainer sofort, wie gut er war – ohne dich vorher zu warnen.',
  aktiv: 'Wie „Rückmeldung“; zusätzlich fragt der Trainer vor einem Patzer nach, ob du den Zug zurücknehmen willst.',
};
// Urteile kommen allein aus Engine-Daten und festen Regeln; kein Sprachmodell wählt Züge.

import { Chess } from './lib/chess.js';
import { detectMotifs } from './motifs.js';
import { planAdvice, positionFeatures } from './features.js';
import { explainMove } from './explain.js';
import { judge, whiteValue, winPct, lineText, terminalValue, isMateV, mateIn, fmtEval } from './analysis.js';

const LABEL = { ungenau: 'Ungenauigkeit', fehler: 'Fehler', patzer: 'Patzer' };
const GLYPH = { ungenau: '?!', fehler: '?', patzer: '??' };
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const pov = (v, c) => (c === 'w' ? v : -v);

// Gemeinsamer Zwischenspeicher für Stellungsbewertungen (auch von der Bewertungsleiste befüllt)
export const posCache = new Map();
export function cachePut(fen, v, pv, depth) {
  const o = posCache.get(fen);
  if (!o || o.depth <= depth) posCache.set(fen, { v, pv: pv || [], depth });
  if (posCache.size > 800) posCache.delete(posCache.keys().next().value);
}

export class Trainer {
  constructor({ getEngine, ui }) {
    this.getEngine = getEngine;
    this.ui = ui; // { show(html, kind), clear(), busy(on), lessonLink(id) }
    this.queue = Promise.resolve();
    this.token = 0;
    this.hint = null; // { fen, stage, best }
    this.pendingComment = null;
    this.chance = null;
  }

  reset() { this.token++; this.hint = null; this.pendingComment = null; this.chance = null; this.ui.clear(); }

  // Anfragen nacheinander abarbeiten, damit keine die andere abbricht
  enqueue(fn) { const p = this.queue.then(fn, fn); this.queue = p.catch(() => {}); return p; }

  analyse(fen, depth = 14, movetime = 1200) {
    const term = terminalValue(new Chess(fen));
    if (term !== null) return Promise.resolve({ v: term, pv: [], depth: 99 });
    const hit = posCache.get(fen);
    if (hit && hit.depth >= depth) return Promise.resolve(hit);
    return this.enqueue(async () => {
      const again = posCache.get(fen);
      if (again && again.depth >= depth) return again;
      const res = await this.getEngine().analyse(fen, { depth, movetime });
      if (!res) return again || null;
      cachePut(fen, whiteValue(res, fen.split(' ')[1]), res.pv, res.depth);
      return posCache.get(fen);
    });
  }

  // ---------- Hinweisknopf (Auf Anfrage und Aktiv) ----------
  async nextHint(fen, color) {
    if (!this.hint || this.hint.fen !== fen) this.hint = { fen, stage: 0 };
    const h = this.hint; const token = this.token;
    h.stage = Math.min(3, h.stage + 1);
    if (h.stage === 1) {
      this.ui.show('<p class="tr-wait">Der Trainer schaut sich die Stellung an …</p>', 'hint');
      const a = await this.analyse(fen, 15);
      if (token !== this.token || this.hint !== h) return null;
      if (!a || !a.pv.length) { this.ui.show('<p>Für einen Hinweis wird Stockfish gebraucht.</p>', 'hint'); return null; }
      h.best = a.pv[0];
      const parts = [];
      const mine = pov(a.v, color);
      if (isMateV(a.v) && mine > 0) parts.push(`<p><b>Hier gibt es ein Matt in ${mateIn(a.v)}.</b> Prüfe alle Schachgebote.</p>`);
      else {
        const own = detectMotifs(fen, a.pv).filter((m) => m.id !== 'matt');
        const threat = await this.threat(fen, color, a.v);
        if (token !== this.token || this.hint !== h) return null;
        if (own.length) parts.push(`<p><b>Achte auf: ${esc(own[0].label)}.</b> Es gibt eine taktische Möglichkeit für dich.</p>${this.lessonBtn(own[0])}`);
        if (threat) parts.push(`<p><b>${own.length ? 'Zugleich droht dein Gegner' : 'Achtung, dein Gegner droht'} etwas${threat.motif ? `: ${esc(threat.motif.label)}` : ''}.</b> Welche deiner Figuren ist angegriffen oder schlecht gedeckt?</p>${threat.motif ? this.lessonBtn(threat.motif) : ''}`);
        if (!parts.length) parts.push(`<p>${this.quietAdvice(fen, color)}</p>`);
      }
      parts.push('<p class="tr-small">Noch ein Tipp auf „Hinweis“ zeigt die Figur, ein weiterer den Zug.</p>');
      this.ui.show(parts.join(''), 'hint');
      return { stage: 1 };
    }
    if (!h.best) return null;
    if (h.stage === 2) { this.ui.show('<p><b>Diese Figur</b> macht den besten Zug.</p><p class="tr-small">Noch ein Tipp zeigt den Zug.</p>', 'hint'); return { stage: 2, from: h.best.slice(0, 2) }; }
    this.ui.show(`<p><b>Bester Zug:</b> ${esc(lineText(fen, [h.best], 1))}</p>`, 'hint');
    return { stage: 3, from: h.best.slice(0, 2), to: h.best.slice(2, 4) };
  }

  // Was droht der Gegner? Dafür wird ihm in Gedanken der Zug überlassen (Nullzug).
  async threat(fen, color, v) {
    const c = new Chess(fen);
    if (c.inCheck()) return null;
    const f = fen.split(' '); f[1] = color === 'w' ? 'b' : 'w'; f[3] = '-';
    const flipped = f.join(' ');
    let t; try { new Chess(flipped); t = await this.analyse(flipped, 12, 800); } catch (_) { return null; }
    if (!t || !t.pv.length) return null;
    const loss = winPct(pov(v, color)) - winPct(pov(t.v, color));
    const mateThreat = isMateV(t.v) && pov(t.v, color) < 0;
    if (loss < 15 && !mateThreat) return null;
    const motif = detectMotifs(flipped, t.pv)[0] || null;
    return { motif, line: t.pv };
  }

  quietAdvice(fen, color) {
    const c = new Chess(fen);
    const moveNo = Number(fen.split(' ')[5]);
    const back = color === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'];
    const undeveloped = back.filter((s) => { const p = c.get(s); return p && p.color === color && /[nb]/.test(p.type); }).length;
    const castled = c.getCastlingRights(color);
    const kingHome = c.findPiece({ type: 'k', color })[0] === (color === 'w' ? 'e1' : 'e8');
    if (moveNo <= 12 && undeveloped >= 2) return 'Keine Taktik in Sicht. <b>Entwickle deine Leichtfiguren</b> – noch stehen ' + undeveloped + ' auf der Grundreihe.';
    if (moveNo <= 15 && kingHome && (castled.k || castled.q)) return 'Keine Taktik in Sicht. <b>Bring deinen König in Sicherheit</b> – rochiere, solange es geht.';
    const plan = planAdvice(fen, color);
    if (plan) return 'Keine direkte Taktik in Sicht. Allgemeiner Plan: ' + plan.text;
    return 'Keine direkte Taktik in Sicht. Verbessere deine am schlechtesten stehende Figur oder besetze eine offene Linie.';
  }

  lessonBtn(m) { return m?.lesson ? `<button type="button" class="chip motif" data-lesson="${m.lesson}">Lektion: ${esc(m.label)}</button>` : ''; }

  // ---------- Aktiv: Prüfung nach dem eigenen Zug ----------
  // prevFen: Stellung vor dem Zug, fen: Stellung danach, m: Zug (chess.js), history: Partieverlauf (verbose)
  async checkMove({ prevFen, fen, m, color, history }) {
    const token = this.token;
    const before = await this.analyse(prevFen, 14);
    const after = await this.analyse(fen, 12, 700);
    if (token !== this.token) return { verdict: null, stale: true };
    if (!before || !after) return { verdict: null };
    const j = judge(before.v, after.v, color);
    const best = before.pv[0];
    const isBest = best === m.from + m.to + (m.promotion || '');
    const out = { verdict: j, best, isBest, before, after };
    // verpasste Chance nach einem Fehler des Computers
    if (this.chance && this.chance.fen === prevFen && !isBest && (j || winPct(pov(before.v, color)) - winPct(pov(after.v, color)) >= 5)) out.missed = this.chance;
    this.chance = null;
    out.refute = j ? (detectMotifs(fen, after.pv)[0] || null) : null;
    out.missedMotif = j ? (detectMotifs(prevFen, before.pv)[0] || null) : null;
    out.opening = j ? openingTip(history, color) : null;
    if (j) { try { out.explain = explainMove({ prevFen, played: m.from + m.to + (m.promotion || ''), best, afterPv: after.pv, beforeV: before.v, afterV: after.v, color }); } catch (e) { out.explain = []; } }
    return out;
  }

  patzerPrompt(r) {
    const why = r.refute ? `Darauf hat dein Gegner eine starke Antwort${r.refute.id === 'matt' ? ' – bis hin zum Matt' : `: ${esc(r.refute.label)}`}.`
      : r.missedMotif ? `Du übersiehst eine deutlich bessere Möglichkeit (${esc(r.missedMotif.label)}).` : 'Dein Gegner hätte darauf eine starke Antwort, oder du übersiehst eine deutlich bessere Möglichkeit.';
    return `<p class="tr-head j-patzer">Achtung – das ist vermutlich ein Patzer.</p><p>${why}</p>
      <div class="actions"><button type="button" class="btn primary" data-tr="undo">Zug zurücknehmen</button><button type="button" class="btn" data-tr="keep">Trotzdem spielen</button></div>`;
  }

  // Kommentar nach Fehlern, verpassten Chancen und Eröffnungstipps (nach der Antwort des Computers gezeigt)
  // Rückmeldung zum eigenen Zug (Stufen „Rückmeldung“ und „Aktiv“)
  feedback(r, prevFen, m, tally) {
    const name = esc(lineText(prevFen, [m.from + m.to + (m.promotion || '')], 1));
    if (!r.best) return `<p class="tr-head">${name}</p><p class="tr-small">Für die Bewertung wird Stockfish gebraucht.</p>`;
    const v = r.keptPatzer ? 'patzer' : r.verdict;
    const parts = [];
    if (v) {
      const eval2 = `<span class="tr-small">(${fmtEval(r.before.v)} → ${fmtEval(r.after.v)})</span>`;
      const why = (r.explain && r.explain.length ? r.explain : [`Besser war ${lineText(prevFen, [r.best], 1)}.`]).map((s) => `<li>${esc(s)}</li>`).join('');
      const motif = r.missedMotif && r.missedMotif.id !== 'matt' ? `<p class="tr-motif"><b>Verpasst:</b> ${esc(r.missedMotif.text)}</p>`
        : r.refute && r.refute.id !== 'matt' ? `<p class="tr-motif"><b>Motiv des Gegners:</b> ${esc(r.refute.text)}</p>` : '';
      parts.push(`<p class="tr-head j-${v}"><span class="glyph">${GLYPH[v]}</span> ${LABEL[v]}: ${name} ${eval2}</p><p class="tr-sub">Warum?</p><ul class="tr-why">${why}</ul>${motif}`);
      const chip = this.lessonBtn(r.missedMotif) || this.lessonBtn(r.refute);
      if (chip) parts.push(chip);
      if (r.opening) parts.push(`<p class="tr-small"><b>Eröffnungstipp:</b> ${esc(r.opening)}</p>`);
    } else if (r.isBest) parts.push(`<p class="tr-head j-best">✓ Bester Zug: ${name}</p>`);
    else parts.push(`<p class="tr-head j-good">✓ Guter Zug: ${name}</p><p class="tr-small">Die Engine bevorzugt knapp ${esc(lineText(prevFen, [r.best], 1))}.</p>`);
    if (r.missed) parts.push(`<p class="tr-head j-fehler">Verpasste Chance</p><p>Der Computer hatte mit ${esc(r.missed.san)} einen Fehler gemacht. ${esc(lineText(r.missed.fen, [r.missed.best], 1))} hätte ${r.missed.motif ? esc(r.missed.motif.label) + ' genutzt' : 'ihn bestraft'}.</p>${this.lessonBtn(r.missed.motif)}`);
    if (r.best) parts.push('<div class="tr-claude" data-claude-slot></div>');
    if (tally) parts.push(`<p class="tr-tally">Bisher: ${tally.best} × bester Zug · ${tally.gut} × gut · ${tally.ungenau} × ?! · ${tally.fehler} × ? · ${tally.patzer} × ??</p>`);
    return parts.join('');
  }

  // Daten für eine Erklärung durch Claude (F460) – nur Engine-Ergebnisse und Regeln der App
  claudeData(r, prevFen, m, color, gameId) {
    const uci = m.from + m.to + (m.promotion || '');
    const c = new Chess(prevFen); c.move(m); const fen = c.fen();
    const pv = (v) => (color === 'w' ? v : -v);
    const v = r.keptPatzer ? 'patzer' : r.verdict;
    const F = positionFeatures(fen);
    return {
      key: `tr:${gameId}:${prevFen}:${uci}`, fen: prevFen, side: color === 'w' ? 'Weiß' : 'Schwarz', mover: 'du',
      played: lineText(prevFen, [uci], 1),
      best: r.best && r.best !== uci ? lineText(prevFen, [r.best], 1) : '',
      bestLine: r.before?.pv?.length ? lineText(prevFen, r.before.pv, 6) : '',
      replyLine: r.after?.pv?.length ? lineText(fen, r.after.pv, 6) : '',
      verdict: v ? LABEL[v] : r.isBest ? 'bester Zug' : 'guter Zug',
      evalBefore: fmtEval(pv(r.before.v)), evalAfter: fmtEval(pv(r.after.v)),
      winBefore: Math.round(winPct(pv(r.before.v))), winAfter: Math.round(winPct(pv(r.after.v))),
      motifs: [r.missedMotif && `verpasst – ${r.missedMotif.text}`, r.refute && `Motiv des Gegners – ${r.refute.text}`].filter(Boolean),
      rules: r.explain || [], features: [...F.w.map((f) => 'Weiß: ' + f.text), ...F.b.map((f) => 'Schwarz: ' + f.text), ...F.open.map((f) => f.text)],
    };
  }

  // Nach dem Zug des Computers: Hat er einen Fehler gemacht? (für den Hinweis auf verpasste Chancen)
  async watchComputer({ prevFen, fen, san, color }) {
    const token = this.token;
    const before = await this.analyse(prevFen, 12, 700);
    const after = await this.analyse(fen, 14);
    if (token !== this.token || !before || !after) return;
    const j = judge(before.v, after.v, color === 'w' ? 'b' : 'w');
    if ((j === 'fehler' || j === 'patzer') && after.pv.length) {
      this.chance = { fen, san, best: after.pv[0], motif: detectMotifs(fen, after.pv)[0] || null };
    }
  }
}

// Eröffnungsgrundsätze (F430): Tipp zum eben gespielten Zug, nur in den ersten zehn Zügen
export function openingTip(history, color) {
  const mine = history.filter((h) => h.color === color);
  const n = mine.length; if (!n || n > 10) return null;
  const m = mine[n - 1];
  const back = color === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'];
  const movedFrom = new Set(mine.slice(0, -1).map((x) => x.from));
  const undeveloped = back.filter((s) => !movedFrom.has(s) && m.from !== s).length;
  if (m.piece === 'q' && n <= 6 && undeveloped >= 3) return 'Frühe Damenzüge kosten oft Zeit: Die Dame wird angegriffen und muss wieder ziehen. Entwickle zuerst Springer und Läufer.';
  if (m.piece === 'k' && !/[kq]/.test(m.flags)) return 'Ein Königszug ohne Rochade nimmt dir das Rochaderecht. Rochiere früh, um den König in Sicherheit zu bringen.';
  const sameTwice = mine.slice(0, -1).some((x) => x.to === m.from) && !m.captured && m.piece !== 'p';
  if (sameTwice && undeveloped >= 2) return 'Du ziehst dieselbe Figur ein zweites Mal, während andere noch auf der Grundreihe stehen. In der Eröffnung zählt jedes Tempo für die Entwicklung.';
  if (m.piece === 'p' && /[abgh]/.test(m.from[0]) && n <= 6 && undeveloped >= 3) return 'Randbauernzüge tragen in der Eröffnung wenig bei. Besser: Zentrum besetzen und Figuren entwickeln.';
  return null;
}

// Eröffnungsbilanz der ersten zehn eigenen Züge (für die Nachanalyse)
export function openingReport(history, color, startFen) {
  if (!startFen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR')) return null;
  const mine = history.filter((h) => h.color === color).slice(0, 10);
  if (mine.length < 4) return null;
  const back = color === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8'];
  const froms = new Set(mine.map((x) => x.from));
  const developed = back.filter((s) => froms.has(s)).length;
  const castle = mine.findIndex((x) => /[kq]/.test(x.flags));
  const center = mine.some((x) => x.piece === 'p' && /^[de]/.test(x.from) && /^[de][45]$/.test(x.to));
  const earlyQueen = mine.slice(0, 5).some((x) => x.piece === 'q');
  return { developed, castled: castle >= 0 ? castle + 1 : null, center, earlyQueen, moves: mine.length };
}
