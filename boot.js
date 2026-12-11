// LensoSchach – Start: erst den gespeicherten Stand abgleichen (sync.js), dann die App laden.
import { initSync } from './sync.js';
try { await initSync({ timeout: 4000 }); } catch (e) { console.error(e); }
await import('./app.js');
