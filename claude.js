// LensoSchach – Erklärungen durch Claude (F460)
// Claude formuliert nur, was die Engine-Daten tragen; die Zugwahl trifft nie das Sprachmodell.
// Der erste Aufruf fordert die Zustimmung an (Dialog der Plattform). Ohne Zustimmung, ohne
// Verbindung oder außerhalb von Claude (iPhone-App) bleiben die regelbasierten Textbausteine.

let samplePromise = null;
let disabledReason = '';

// Liefert die Funktion zum Fragen von Claude oder null (nicht verfügbar)
export function getSample() {
  if (disabledReason) return Promise.resolve(null);
  if (!samplePromise) {
    samplePromise = (async () => {
      try {
        if (!window.claude || typeof window.claude.use !== 'function') return null;
        return (await window.claude.use('sample')) || null;
      } catch (_) { return null; }
    })();
  }
  return samplePromise;
}
export const claudeDisabled = () => disabledReason;

// Erlaubte Züge: alle SAN-Züge aus den Engine-Daten (ohne + und #)
const norm = (s) => s.replace(/[+#!?]/g, '');
// Figurenzüge und Schlagzüge in deutscher Notation, etwa Sxd5, Lb5, exd5, Tfe1, O-O
const SAN_RE = /\b(?:[KDTLS][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[DTLS])?)[+#]?/g;

export function unknownMoves(text, allowed) {
  const ok = new Set(allowed.map(norm));
  const found = text.match(SAN_RE) || [];
  return [...new Set(found.map(norm))].filter((m) => !ok.has(m));
}

const cache = new Map();

// data: { key, fen, side, mover ('du'|'computer'), played, best, bestLine, replyLine, verdict,
//         evalBefore, evalAfter, winBefore, winAfter, motifs[], rules[], features[], allowed[] }
// Liefert { text, warn } oder wirft { code, message }
export async function explainWithClaude(data, { onText, signal } = {}) {
  if (cache.has(data.key)) return cache.get(data.key);
  const sample = await getSample();
  if (!sample) throw { code: 'unavailable', message: 'Claude ist hier nicht verfügbar.' };
  const facts = [
    `Stellung vor dem Zug (FEN): ${data.fen}`,
    `Am Zug war: ${data.side} (${data.mover === 'du' ? 'der Lernende' : 'der Computer-Gegner'})`,
    `Gespielter Zug: ${data.played}`,
    data.verdict ? `Bewertung des Zuges nach Lichess-Verfahren: ${data.verdict}` : 'Der Zug ist laut Engine in Ordnung.',
    data.best ? `Bester Zug laut Stockfish: ${data.best}${data.bestLine ? ` (Hauptvariante: ${data.bestLine})` : ''}` : '',
    data.replyLine ? `Beste Fortsetzung des Gegners nach dem gespielten Zug laut Stockfish: ${data.replyLine}` : '',
    `Stockfish-Bewertung aus Sicht von ${data.side}: vorher ${data.evalBefore}, nachher ${data.evalAfter} (Bauerneinheiten; M = Matt)`,
    data.winBefore != null ? `Gewinnaussichten aus Sicht von ${data.side}: vorher ${data.winBefore} %, nachher ${data.winAfter} %` : '',
    data.motifs?.length ? `Erkannte taktische Motive: ${data.motifs.join('; ')}` : 'Kein taktisches Standardmotiv erkannt.',
    data.features?.length ? `Stellungsmerkmale nach dem Zug: ${data.features.join('; ')}` : '',
    data.rules?.length ? `Regelbasierte Erklärung der App: ${data.rules.join(' ')}` : '',
  ].filter(Boolean).join('\n');
  const prompt = `Du bist Schachtrainer in der Lern-App LensoSchach. Erkläre einem Wiedereinsteiger (Wertung etwa 800 bis 1000) auf Deutsch, in der Du-Form und in 3 bis 5 kurzen Sätzen, warum der gespielte Zug gut oder schlecht ist und worum es in der Stellung geht.

Strenge Regeln:
- Stütze dich ausschließlich auf die Daten unten. Sie stammen von der Engine Stockfish und aus Regeln der App.
- Nenne keine Züge und Varianten, die nicht in den Daten stehen. Erfinde keine Drohungen, Figuren oder Felder.
- Wenn die Daten den Grund nicht hergeben, sag das offen, statt zu raten.
- Verwende deutsche Figurenbuchstaben (K, D, T, L, S) wie in den Daten.
- Keine Überschrift, keine Aufzählung, kein Markdown. Sprich den Lernenden mit „du“ an${data.mover === 'du' ? '' : ' (der Zug stammt vom Computer-Gegner)'}.

Daten:
${facts}`;
  const res = await sample(prompt, {
    modelTier: 'default',
    signal,
    onText: onText ? ({ text }) => onText(text) : undefined,
  });
  const text = String(res?.text || '').trim();
  const out = { text, warn: unknownMoves(text, [...(facts.match(SAN_RE) || []), ...(data.allowed || [])]) };
  if (text) cache.set(data.key, out);
  return out;
}

// Merkt sich eine Ablehnung, damit der Knopf verschwindet
export function noteFailure(err) {
  if (err && err.code === 'not_granted') disabledReason = 'not_granted';
}
