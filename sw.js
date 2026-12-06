// Service Worker: speichert alle App-Dateien auf dem Gerät, damit die App offline startet.
//
// WICHTIG: Nach jeder Änderung an der App die VERSION erhöhen!
// Nur dann lädt das Handy die neuen Dateien. Die neue Version ist ab dem
// übernächsten Öffnen aktiv: beim ersten Öffnen wird sie im Hintergrund geladen.

const VERSION = 'v10';
const CACHE = `finanzen-${VERSION}`;

const FILES = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './js/app.js',
  './js/store.js',
  './js/format.js',
  './js/ui.js',
  './js/stats.js',
  './js/importer.js',
  './js/editor.js',
  './js/views/entry.js',
  './js/views/list.js',
  './js/views/report.js',
  './js/views/review.js',
  './js/views/trend.js',
  './js/views/settings.js',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// Neue Version: alle Dateien herunterladen und speichern
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

// Alte Versionen aufräumen
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Anfragen zuerst aus dem Speicher beantworten (schnell und offline), sonst aus dem Netz
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true })
      .then((cached) => cached ?? fetch(event.request)),
  );
});

// Die App fragt nach der Versionsnummer (wird unter Einstellungen angezeigt)
self.addEventListener('message', (event) => {
  if (event.data === 'version') event.source.postMessage({ version: VERSION });
});
