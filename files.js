// LensoSchach – Dateien an den Nutzer geben (Sicherung, PGN)
// Im Artefakt über die Plattform-Funktion „downloads“ (die Plattform fragt nach und erlaubt nur bestimmte Endungen;
// .pgn gehört nicht dazu, daher wird dort „….pgn.txt“ gespeichert). In der Web-App auf Touch-Geräten über das
// Teilen-Menü, sonst als gewöhnlicher Download.
const ALLOWED = /\.(txt|json|md|csv)$/i;

export async function saveFile(name, text, mime = 'text/plain') {
  try {
    const dl = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('downloads') : null;
    if (dl) {
      const filename = ALLOWED.test(name) ? name : `${name}.txt`;
      try { await dl.save({ filename, data: text }); return { ok: true, msg: `Gespeichert als „${filename}“.` }; } catch (e) {
        if (e?.code === 'declined') return { ok: false, msg: 'Speichern abgebrochen.' };
        if (e?.code === 'rate_limited') return { ok: false, msg: 'Ein Speichern-Dialog ist schon offen. Bitte kurz warten.' };
        // sonst unten weiter
      }
    }
  } catch (_) { /* weiter mit dem Browser */ }
  const file = new File([text], name, { type: mime });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return { ok: true, msg: 'Datei geteilt.' }; } catch (e) { if (e.name === 'AbortError') return { ok: false, msg: 'Teilen abgebrochen.' }; }
  }
  try {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true, msg: `Gespeichert als „${name}“. Falls kein Download erscheint: den Text kopieren.` };
  } catch (_) {
    return { ok: false, msg: 'Speichern nicht möglich – bitte den Text kopieren.' };
  }
}

// Text in die Zwischenablage; sonst markieren, damit der Nutzer selbst kopieren kann
export async function copyText(text, area) {
  try { await navigator.clipboard.writeText(text); return 'In die Zwischenablage kopiert.'; } catch (_) {
    if (area) { area.focus(); area.select(); }
    return 'Text markiert – jetzt mit Strg+C (Mac: ⌘+C) kopieren.';
  }
}
