const CACHE = 'infinite-yajilin-app-v24';
const ASSETS = [
  './index.html', './rules.html', './style.css', './favicon.svg',
  ...['board.mjs', 'cache.mjs', 'exact.mjs', 'first-puzzle.mjs', 'generator-worker.mjs', 'generator.mjs',
    'hint-worker.mjs', 'human.mjs', 'icons.mjs', 'model.mjs', 'player-marks.mjs', 'player.mjs', 'quality.mjs', 'theme-init.js'].map((name) => './src/' + name),
  ...['cadical.js', 'cadical.wasm', 'index.js', 'options.generated.js'].map((name) => './vendor/cadical/' + name),
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((name) => name.startsWith('infinite-yajilin-app-') && name !== CACHE)
    .map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  const url = new URL(event.request.url);
  if (event.request.mode === 'navigate') {
    const page = url.pathname.endsWith('/rules.html') ? './rules.html' : './index.html';
    event.respondWith(fetch(event.request).catch(() => caches.match(page)));
  } else {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
  }
});
