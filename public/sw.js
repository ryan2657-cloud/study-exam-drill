const CACHE_NAME = 'exam-drill-cache-v19';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=20261217-01',
  './manifest.webmanifest',
  './icon.svg',
  './js/app.js?v=20261217-01',
  './js/dataLoader.js?v=20261217-01',
  './js/quizEngine.js?v=20261217-01',
  './js/storage.js?v=20261217-01',
  './js/studyFormatter.js?v=20261217-01',
  './data/subjects.json',
  './data/world-culture-2026.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.pathname === '/__hot_reload') return;

  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((response) => {
        const contentType = response.headers.get('content-type') || '';
        if (
          response &&
          response.ok &&
          event.request.url.startsWith(self.location.origin) &&
          !contentType.includes('text/event-stream')
        ) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
