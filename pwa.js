// LensoSchach – Web-App für den Home-Bildschirm: Service Worker, Update-Hinweis, Installationshinweis (iPhone)
(function () {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function banner(text, label, act) {
    document.querySelector('.pwa-banner')?.remove();
    const el = document.createElement('div');
    el.className = 'pwa-banner'; el.setAttribute('role', 'status');
    const p = document.createElement('p'); p.textContent = text;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn primary'; b.textContent = label;
    const x = document.createElement('button'); x.type = 'button'; x.className = 'btn ghost icon'; x.setAttribute('aria-label', 'Schließen'); x.textContent = '×';
    b.onclick = () => { act(); el.remove(); };
    x.onclick = () => el.remove();
    el.append(p, b, x);
    document.body.appendChild(el);
  }

  window.addEventListener('load', async () => {
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.register('sw.js');
        let updating = false;
        const offer = (w) => banner('Eine neue Version von LensoSchach ist bereit.', 'Aktualisieren', () => { updating = true; w.postMessage('skipWaiting'); });
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
        });
        navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
        // Beim Zurückkehren in die App nach Updates sehen
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
      } catch (e) { console.warn('Service Worker nicht registriert:', e); }
    }
    // Dauerhaften Speicher erbitten (Safari gewährt ihn vor allem Apps auf dem Home-Bildschirm)
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    // iPhone/iPad in Safari: Hinweis, wie man die App auf den Home-Bildschirm legt
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let seen = null; try { seen = localStorage.getItem('lenso.pwaHint'); } catch (_) {}
    if (ios && !standalone && !seen) {
      banner('Als App nutzen: unten auf das Teilen-Symbol tippen, dann „Zum Home-Bildschirm“.', 'Verstanden', () => { try { localStorage.setItem('lenso.pwaHint', '1'); } catch (_) {} });
    }
  });
})();
