// LensoSchach – Fortschritt sichern und laden (Übertrag zwischen der App in Claude und der Web-App auf dem iPhone)
// Sichert alle Einträge "lenso.*" außer zwischengespeicherten Auswertungen (lassen sich neu berechnen).

import { touched, flush } from './sync.js';

const SKIP = new Set(['lenso.analysis', 'lenso.analysis.open', 'lenso.pwaHint']);
const $ = (s) => document.querySelector(s);

function collect() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('lenso.') && !SKIP.has(k)) data[k] = localStorage.getItem(k);
  }
  return { app: 'LensoSchach', format: 1, created: new Date().toISOString(), data };
}

function parse(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (_) { return { error: 'Das ist keine gültige Sicherung (kein lesbares JSON).' }; }
  if (!obj || obj.app !== 'LensoSchach' || typeof obj.data !== 'object') return { error: 'Die Datei stammt nicht aus LensoSchach.' };
  const entries = Object.entries(obj.data).filter(([k, v]) => k.startsWith('lenso.') && typeof v === 'string');
  for (const [, v] of entries) { try { JSON.parse(v); } catch (_) { return { error: 'Die Sicherung ist beschädigt.' }; } }
  return { entries, created: obj.created };
}

function summary(entries) {
  const get = (k) => { const e = entries.find(([key]) => key === k); try { return e ? JSON.parse(e[1]) : null; } catch (_) { return null; } };
  const r = get('lenso.rewards'); const p = get('lenso.progress'); const g = get('lenso.games');
  const lessons = p ? Object.values(p.lessons || {}).filter((x) => x.passed).length : 0;
  return `${r ? r.points : 0} Punkte, ${lessons} ${lessons === 1 ? 'Lektion' : 'Lektionen'}, ${g ? g.length : 0} Partien`;
}

export function setupBackup() {
  const msg = (t) => { $('#bk-msg').textContent = t; };
  let pending = null;

  const offer = (text) => {
    const r = parse(text);
    if (r.error) { msg(r.error); $('#bk-apply').hidden = true; pending = null; return; }
    pending = r.entries;
    const when = r.created ? new Date(r.created).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : 'unbekannt';
    msg(`Sicherung vom ${when}: ${summary(r.entries)}.`);
    const b = $('#bk-apply');
    b.textContent = 'Übernehmen – ersetzt den Stand auf diesem Gerät';
    b.hidden = false;
  };

  $('#bk-export').onclick = async () => {
    const json = JSON.stringify(collect());
    const name = `LensoSchach-Sicherung-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([json], name, { type: 'application/json' });
    // Auf Touch-Geräten über das Teilen-Menü (Sichern in „Dateien“, AirDrop), sonst als Download
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'LensoSchach-Sicherung' }); msg('Sicherung geteilt.'); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a'); a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      msg(`Gesichert als „${name}“. Falls kein Download erscheint: „Als Text“ nutzen.`);
    } catch (_) {
      msg('Download nicht möglich – nutze „Als Text“.');
    }
  };

  $('#bk-text').onclick = () => {
    const box = $('#bk-box'); box.hidden = !box.hidden;
    if (!box.hidden) { const area = $('#bk-area'); area.value = JSON.stringify(collect()); area.select(); msg('Text markiert – kopieren und auf dem anderen Gerät hier einfügen.'); }
  };
  $('#bk-from-text').onclick = () => offer($('#bk-area').value.trim());

  $('#bk-import').onclick = () => $('#bk-file').click();
  $('#bk-file').onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 5e6) { msg('Die Datei ist zu groß für eine LensoSchach-Sicherung.'); return; }
    offer(await f.text());
  };

  $('#bk-apply').onclick = async () => {
    if (!pending) return;
    const keys = new Set();
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('lenso.')) { localStorage.removeItem(k); keys.add(k); } }
    for (const [k, v] of pending) { localStorage.setItem(k, v); keys.add(k); }
    for (const k of keys) touched(k); // die Sicherung ist jetzt der neueste Stand, auch in der Datenbank
    msg('Übernommen. Die App startet neu …');
    await Promise.race([flush(), new Promise((r) => setTimeout(r, 5000))]);
    setTimeout(() => location.reload(), 300);
  };
}
