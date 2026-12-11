// LensoSchach – Dauerhafte Speicherung (D020, T7)
// Arbeitskopie ist der Browserspeicher (schnell, auch offline). Im Artefakt spiegelt dieses Modul alle Einträge
// „lenso.*“ zusätzlich in die Datenbank der Artefakt-Plattform, privat je Person unter data/users/<id>/.
// So übersteht der Fortschritt auch einen geleerten Browserspeicher oder den Wechsel auf einen anderen Rechner.
// Auf dem iPhone (GitHub Pages) gibt es diese Datenbank nicht; dort bleibt es beim Browserspeicher und der
// Sicherungsdatei. Abgleich je Eintrag: der jüngere Stand gewinnt (Zeitstempel der letzten Änderung).

const PREFIX = 'lenso.';
const META = 'lenso~sync';                     // Zeitstempel je Eintrag; beginnt bewusst nicht mit „lenso.“
const SKIP = new Set(['lenso.analysis', 'lenso.analysis.open', 'lenso.pwaHint']); // Zwischenspeicher, neu berechenbar
const PART = 60000;                            // Zeichen je Teildokument (≤ 240 KB auch bei 4-Byte-Zeichen)
const tracked = (k) => typeof k === 'string' && k.startsWith(PREFIX) && !SKIP.has(k);

const S = { mode: 'local', db: null, coll: null, dirty: new Set(), timer: null, busy: false, last: null, error: '', pending: null, listeners: new Set(), written: new Map() };
let meta = {};
try { meta = JSON.parse(localStorage.getItem(META) || '{}') || {}; } catch (_) { meta = {}; }
const saveMeta = () => { try { localStorage.setItem(META, JSON.stringify(meta)); } catch (_) { /* ohne Speicher */ } };
const emit = () => { for (const f of S.listeners) { try { f(status()); } catch (_) { /* weiter */ } } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function status() {
  return { mode: S.mode, last: S.last, error: S.error, pending: !!S.pending, dirty: S.dirty.size };
}
export function onStatus(f) { S.listeners.add(f); return () => S.listeners.delete(f); }

// Von der App nach jedem Schreiben oder Löschen eines Eintrags aufgerufen
export function touched(key) {
  if (!tracked(key)) return;
  meta[key] = Date.now(); saveMeta();
  S.dirty.add(key);
  schedule();
}
function schedule(ms = 1500) {
  if (S.mode !== 'db') return;
  clearTimeout(S.timer);
  S.timer = setTimeout(() => flush(), ms);
}

function localKeys() {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (tracked(k)) out.push(k); }
  return out;
}

// Liest alle Dokumente der Person; Teile langer Einträge werden zusammengesetzt
async function pull() {
  const snap = await S.coll.get();
  const docs = new Map(snap.docs.filter((d) => d.exists).map((d) => [d.id, d.data()]));
  const remote = new Map();
  for (const [id, body] of docs) {
    if (id.includes('~') || !tracked(id) || typeof body?.t !== 'number') continue;
    if (body.del) { remote.set(id, { t: body.t, v: null }); continue; }
    let v = typeof body.v === 'string' ? body.v : null;
    if (body.parts) {
      const parts = [];
      for (let i = 0; i < body.parts; i++) { const p = docs.get(`${id}~${i}`); if (typeof p?.v !== 'string' || p.t !== body.t) { v = null; break; } parts.push(p.v); }
      if (parts.length === body.parts) v = parts.join('');
    }
    if (v !== null) remote.set(id, { t: body.t, v });
  }
  return remote;
}

// Vergleicht Datenbank und Browserspeicher; liefert die Einträge, die aus der Datenbank kommen sollten
function plan(remote) {
  const take = []; const local = new Set(localKeys());
  for (const [k, r] of remote) {
    const lt = meta[k] || 0;
    if (r.t > lt) take.push([k, r]);
    else if (lt > r.t) S.dirty.add(k);
    else if (r.v !== null) S.written.set(k, r.v);
  }
  for (const k of local) if (!remote.has(k)) S.dirty.add(k);
  return take;
}
function apply(take) {
  for (const [k, r] of take) {
    if (r.v === null) localStorage.removeItem(k); else localStorage.setItem(k, r.v);
    meta[k] = r.t; S.written.set(k, r.v);
  }
  saveMeta();
}

async function writeKey(k) {
  const v = localStorage.getItem(k);
  if (!meta[k]) { meta[k] = Date.now(); saveMeta(); }
  const t = meta[k];
  if (S.written.has(k) && S.written.get(k) === v) return;
  const doc = (id) => S.coll.doc(id);
  if (v === null) { await doc(k).set({ t, del: true }); S.written.set(k, null); return; }
  if (v.length <= PART) { await doc(k).set({ t, v }); S.written.set(k, v); return; }
  const n = Math.ceil(v.length / PART);
  for (let i = 0; i < n; i++) await doc(`${k}~${i}`).set({ t, v: v.slice(i * PART, (i + 1) * PART) });
  await doc(k).set({ t, parts: n });
  S.written.set(k, v);
}

export async function flush() {
  if (S.mode !== 'db' || S.busy || !S.dirty.size) return;
  S.busy = true; clearTimeout(S.timer);
  const keys = [...S.dirty]; S.dirty.clear();
  try {
    for (const k of keys) {
      try { await writeKey(k); } catch (e) {
        if (e?.code === 'unavailable') { await sleep(800 + Math.random() * 800); try { await writeKey(k); continue; } catch (_) { /* unten */ } }
        S.dirty.add(k);
        S.error = e?.code === 'quota_exceeded' ? 'Der Speicher in der Datenbank ist voll.' : e?.code === 'revoked' ? 'Kein Zugriff mehr auf die Datenbank.' : 'Speichern in der Datenbank gerade nicht möglich; der Stand bleibt auf diesem Gerät und wird später übertragen.';
        if (e?.code === 'revoked' || e?.code === 'not_granted' || e?.code === 'capability_disabled') { S.mode = 'local'; break; }
      }
    }
    if (!S.dirty.size) { S.error = ''; S.last = Date.now(); }
  } finally { S.busy = false; emit(); if (S.dirty.size && S.mode === 'db') schedule(20000); }
}

// Verbindet mit der Datenbank und gleicht ab. Wartet höchstens `timeout` ms, damit der Start nicht hängt;
// kommt die Datenbank später mit einem neueren Stand, bietet die App ihn zum Laden an (pendingApply).
export async function initSync({ timeout = 4000 } = {}) {
  const claude = window.claude;
  if (!claude || typeof claude.use !== 'function') return status();
  const work = (async () => {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    const uid = user ? await user.id() : null;
    if (!db || !uid) return null;
    S.db = db; S.coll = db.collection(`data/users/${uid}`);
    return pull();
  })();
  let timedOut = false;
  const remote = await Promise.race([work.catch(() => null), sleep(timeout).then(() => { timedOut = true; return undefined; })]);
  if (!timedOut) {
    if (remote) { apply(plan(remote)); S.mode = 'db'; S.last = Date.now(); schedule(500); }
    emit(); return status();
  }
  // Zu langsam: mit dem lokalen Stand starten, später abgleichen
  work.then((r) => {
    if (!r) return;
    S.mode = 'db';
    const take = plan(r);
    if (take.length) S.pending = take; else S.last = Date.now();
    schedule(500); emit();
  }).catch(() => {});
  return status();
}

// Übernimmt einen später eingetroffenen neueren Stand (die App lädt danach neu)
export function applyPending() {
  if (!S.pending) return false;
  for (const [k] of S.pending) S.dirty.delete(k);
  apply(S.pending); S.pending = null; return true;
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', () => { flush(); });
}
