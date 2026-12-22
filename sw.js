// Offline support: cache the app shell; serve from cache, refresh in the background.
// Bump VERSION when the file list changes.
const VERSION = 'v50';
const CACHE = 'rt-' + VERSION;
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'src/app.js', 'src/pgn.js', 'src/position.js', 'src/smart.js', 'src/review.js', 'src/quiz.js', 'src/effects.js',
  'src/sync.js', 'src/firebase-config.js', 'src/stats.js', 'src/engine.js', 'src/book.js', 'src/build.js', 'src/cards.js', 'src/analysis.js', 'src/puzzles.js', 'src/structure.js', 'src/notes.js', 'src/endgames.js', 'src/tablebase.js', 'src/coach.js',
  'src/ui/state.js', 'src/ui/dom.js', 'src/ui/player.js', 'src/ui/eval.js', 'src/ui/repertoire.js', 'src/ui/board.js', 'src/ui/games.js', 'src/ui/tree.js', 'src/ui/book.js', 'src/ui/stats.js', 'src/ui/offline.js', 'src/ui/practice.js', 'src/ui/sync.js', 'src/ui/sections.js', 'src/ui/mistakes.js', 'src/ui/puzzles.js', 'src/ui/middlegames.js', 'src/ui/notes.js', 'src/ui/playout.js', 'src/ui/drills.js', 'src/ui/coach.js', 'src/ui/timing.js', 'src/ui/record.js', 'src/ui/remove.js',
  'vendor/chess.mjs', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('rt-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The page asks which version is running (shown on the Repertoires screen).
self.addEventListener('message', e => { if (e.data === 'version' && e.ports[0]) e.ports[0].postMessage(VERSION); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // Lichess API etc. go to the network
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net.catch(() => c.match('index.html'));
  }));
});
