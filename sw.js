/* Estante · service worker (offline primero) */
const VERSION = 'estante-v12';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './covers/cartas.svg',
  './covers/casa.svg',
  './covers/cuaderno.svg',
  './covers/domingos.svg',
  './covers/faro.svg',
  './covers/sal.svg',
  './covers/taller.svg',
  './css/app.css',
  './css/estante.css',
  './fuentes/Caveat-normal-400_700-latin-ext.woff2',
  './fuentes/Caveat-normal-400_700-latin.woff2',
  './fuentes/Fraunces-italic-300_900-latin-ext.woff2',
  './fuentes/Fraunces-italic-300_900-latin.woff2',
  './fuentes/Fraunces-normal-300_900-latin-ext.woff2',
  './fuentes/Fraunces-normal-300_900-latin.woff2',
  './fuentes/Inter-normal-300_800-latin-ext.woff2',
  './fuentes/Inter-normal-300_800-latin.woff2',
  './fuentes/Newsreader-italic-300_700-latin-ext.woff2',
  './fuentes/Newsreader-italic-300_700-latin.woff2',
  './fuentes/Newsreader-normal-300_700-latin-ext.woff2',
  './fuentes/Newsreader-normal-300_700-latin.woff2',
  './fuentes/fuentes.css',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/mark-96.png',
  './js/app.js',
  './js/db.js',
  './js/ficha.js',
  './js/files.js',
  './js/folders.js',
  './js/backup.js',
  './js/demo/cartas.js',
  './js/demo/casa.js',
  './js/demo/cuaderno.js',
  './js/demo/domingos.js',
  './js/demo/faro.js',
  './js/demo/sal.js',
  './js/demo/taller.js',
  './js/icons.js',
  './js/journal.js',
  './js/library.js',
  './js/metadata.js',
  './js/parsers.js',
  './js/reader.js',
  './js/openrouter.js',
  './js/opds.js',
  './js/translations.js',
  './js/seed.js',
  './js/util.js',
  './js/widget.js',
  './vendor/cfb.min.js',
  './vendor/jszip.min.js',
  './vendor/mammoth.browser.min.js',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './vendor/unrar.js',
  './vendor/unrar.wasm'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return Promise.all(SHELL.map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () { /* seguimos */ });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return; /* Google Books / Open Library van directos a la red */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (r) {
        const cp = r.clone();
        caches.open(VERSION).then(function (c) { c.put('index.html', cp); });
        return r;
      }).catch(function () {
        return caches.match('index.html').then(function (r) { return r || caches.match('./'); });
      })
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (r) {
        if (r && r.ok && r.type === 'basic') {
          const cp = r.clone();
          caches.open(VERSION).then(function (c) { c.put(req, cp); });
        }
        return r;
      });
    })
  );
});
