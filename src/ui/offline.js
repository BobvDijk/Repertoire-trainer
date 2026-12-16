// Offline and install.
import { $, note } from './dom.js';

/* ---------- offline / install ---------- */
// Updates: the service worker serves the app from its offline copy and installs a new version in
// the background. When that happens just after opening, switch to it right away; later, offer a
// reload instead of interrupting. Also look for a new version whenever the app comes back to the front.
const OPENED = Date.now();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadVersion = !!navigator.serviceWorker.controller; // not on the very first visit
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadVersion || reloading) return;
    if (Date.now() - OPENED < 15000) { reloading = true; location.reload(); return; }
    note('A new version of the app is ready. <button id="appreload" class="p" style="padding:3px 12px;min-height:0;font-size:13px">Reload</button>');
    $('#appver').textContent = 'A new version is ready: reload the app to use it.';
  });
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  // which version is running (shown on the Repertoires screen)
  navigator.serviceWorker.ready.then(() => {
    const c = navigator.serviceWorker.controller; if (!c) return;
    const ch = new MessageChannel();
    ch.port1.onmessage = e => { if (!$('#appver').textContent) $('#appver').textContent = 'App version ' + e.data; };
    c.postMessage('version', [ch.port2]);
  }).catch(() => {});
}
