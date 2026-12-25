/* Офлайн-кэш PWA: статика + данные (данные кэшируются отдельно, обновляются fetch'ем).
   v15: кэшируются ТОЛЬКО успешные ответы (r.ok) — иначе 404 из окна деплоя
   навсегда «ломал» картинки в cache-first; старые кэши удаляются при activate. */
const VERSION = 'ia3-v58';
const STATIC = [
  './', './index.html', './styles.css', './core.js', './live.js', './view-game.js', './view-battle.js', './data/battle.js', './view-hero.js', './view-runes.js', './view-storage.js', './view-harmony.js',
  './view-stats.js', './view-switch.js', './data/stat-info.js', './view-premium.js',
  './view-advice.js', './builds-engine.js', './view-skills.js', './view-starmap.js', './now-engine.js', './view-now.js', './opt-engine.js',
  './view-gear.js', './forge-engine.js', './view-forge.js', './view-progress.js', './view-account.js', './view-broadcast.js', './pet-engine.js', './pet-build.js', './ref-engine.js',
  './manifest.webmanifest', './icon.svg', './assets/game/manifest.js',
  ...['latin', 'cyrillic'].flatMap((s) => [400, 500, 700, 800].map((w) => `./fonts/roboto-${s}-${w}-normal.woff2`)),
  './data/meta.json', './data/classes.json', './data/starmap.json',
  './data/gear.json', './data/forge.json', './data/systems.json',
  './data/meta.js', './data/classes.js', './data/starmap.js',
  './data/gear.js', './data/forge.js', './data/systems.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION + ':static').then((c) => c.addAll(STATIC.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)),
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Данные: network-first (свежие), статика: cache-first. Кэш — только при r.ok.
  const isData = url.pathname.includes('/data/');
  if (isData) {
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(VERSION + ':data').then((c) => c.put(e.request, copy));
      }
      return r;
    }).catch(() => caches.match(e.request)));
  } else {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(VERSION + ':static').then((c) => c.put(e.request, copy));
      }
      return r;
    })));
  }
});
