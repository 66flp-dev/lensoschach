// LensoSchach – Service Worker: hält alle Dateien für den Offline-Betrieb vor.
// Version 5dd97a8504c1 (wird beim Bauen aus den Prüfsummen aller Dateien gebildet).
const CACHE = 'lensoschach-5dd97a8504c1';
const FILES = [
 "./",
 "analysis.js",
 "app.css",
 "app.js",
 "backup.js",
 "board.js",
 "claude.js",
 "engine.js",
 "evalbar.js",
 "explain.js",
 "features.js",
 "goals.js",
 "index.html",
 "learn.js",
 "levels.js",
 "manifest.webmanifest",
 "motifs.js",
 "openings.js",
 "pwa.js",
 "reward.js",
 "sound.js",
 "tasks.js",
 "trainer.js",
 "data/diagnose.json",
 "data/puzzles.json",
 "engine/COPYING-GPL3.txt",
 "engine/stockfish-19-asm.js",
 "engine/stockfish-19-lite-single.js",
 "engine/stockfish-19-lite-single.wasm",
 "fonts/LICENSE-inter-tight.txt",
 "fonts/LICENSE-inter.txt",
 "fonts/LICENSE-source-sans-3.txt",
 "fonts/LICENSE-spectral.txt",
 "fonts/fonts.css",
 "fonts/inter-latin-400-normal.woff2",
 "fonts/inter-latin-500-normal.woff2",
 "fonts/inter-latin-600-normal.woff2",
 "fonts/inter-tight-latin-500-normal.woff2",
 "fonts/inter-tight-latin-600-normal.woff2",
 "fonts/inter-tight-latin-700-normal.woff2",
 "fonts/source-sans-3-latin-400-normal.woff2",
 "fonts/source-sans-3-latin-600-normal.woff2",
 "fonts/spectral-latin-500-normal.woff2",
 "fonts/spectral-latin-600-normal.woff2",
 "icons/apple-touch-icon.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "lessons/a-abzug.json",
 "lessons/a-doppelangriff.json",
 "lessons/a-eroeffnung.json",
 "lessons/a-fesselung.json",
 "lessons/a-gabel.json",
 "lessons/a-kontrollblick.json",
 "lessons/a-matt-dame.json",
 "lessons/a-matt-turm.json",
 "lessons/a-mattbilder.json",
 "lessons/a-opposition.json",
 "lessons/a-quadrat.json",
 "lessons/a-spiess.json",
 "lessons/b-ablenkung.json",
 "lessons/b-beseitigung.json",
 "lessons/b-grundreihe.json",
 "lessons/b-hinlenkung.json",
 "lessons/b-kandidatenzuege.json",
 "lessons/b-laeuferopfer.json",
 "lessons/b-opfer.json",
 "lessons/b-raeumung.json",
 "lessons/b-roentgen.json",
 "lessons/b-stille-zuege.json",
 "lessons/b-ueberlastung.json",
 "lessons/b-verstellung.json",
 "lessons/b-verteidigung.json",
 "lessons/b-visualisierung.json",
 "lessons/b-zwischenzug.json",
 "lessons/c-bauernketten.json",
 "lessons/c-bauernschwaechen.json",
 "lessons/c-blockade.json",
 "lessons/c-freibauer.json",
 "lessons/c-haengende-bauern.json",
 "lessons/c-karlsbad.json",
 "lessons/c-koenigssicherheit.json",
 "lessons/c-laeufer.json",
 "lessons/c-maroczy-igel.json",
 "lessons/c-offene-linie.json",
 "lessons/c-plan.json",
 "lessons/c-prophylaxe.json",
 "lessons/c-qualitaetsopfer.json",
 "lessons/c-springer-laeufer.json",
 "lessons/c-ungleichgewichte.json",
 "lessons/c-vorposten.json",
 "lessons/c-zwei-schwaechen.json",
 "lessons/e-aktiver-turm.json",
 "lessons/e-bauernmehrheit.json",
 "lessons/e-damenendspiel.json",
 "lessons/e-festungen.json",
 "lessons/e-kurze-seite.json",
 "lessons/e-lucena.json",
 "lessons/e-philidor.json",
 "lessons/e-springer-laeufer.json",
 "lessons/e-turm-hinter-freibauer.json",
 "lessons/e-vancura.json",
 "lessons/e-zugzwang.json",
 "lessons/f-analyse.json",
 "lessons/f-jahrhundert.json",
 "lessons/f-oper.json",
 "lessons/f-saavedra.json",
 "lessons/f-themen-endspiel.json",
 "lessons/f-themen-linie.json",
 "lessons/f-themen-taktik.json",
 "lessons/f-zugzwang.json",
 "lessons/index.json",
 "lib/LICENSE-chess.js.txt",
 "lib/chess.js",
 "openings/comp-alapin.json",
 "openings/comp-aljechin.json",
 "openings/comp-carokann.json",
 "openings/comp-drache.json",
 "openings/comp-franzoesisch.json",
 "openings/comp-italienisch.json",
 "openings/comp-koenigsgambit.json",
 "openings/comp-najdorf.json",
 "openings/comp-pirc.json",
 "openings/comp-russisch.json",
 "openings/comp-scheveningen.json",
 "openings/comp-schottisch.json",
 "openings/comp-skandinavisch.json",
 "openings/comp-spanisch.json",
 "openings/comp-sweschnikow.json",
 "openings/comp-taimanow.json",
 "openings/index.json",
 "openings/rep-damengambit.json",
 "openings/rep-e5.json",
 "openings/rep-qgd.json",
 "pieces/bB.svg",
 "pieces/bK.svg",
 "pieces/bN.svg",
 "pieces/bP.svg",
 "pieces/bQ.svg",
 "pieces/bR.svg",
 "pieces/wB.svg",
 "pieces/wK.svg",
 "pieces/wN.svg",
 "pieces/wP.svg",
 "pieces/wQ.svg",
 "pieces/wR.svg"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lensoschach-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (err) {
      if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
      throw err;
    }
  })());
});
