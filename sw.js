// Rumah Kita offline helper. Tries the internet first, so updates appear quickly;
// falls back to the saved copy when you are offline.
const CACHE = 'rumah-kita-v15';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'money.js', 'restock.js', 'calendar.js', 'pets.js', 'profiles.js', 'recipes.js', 'extras.js', 'memories.js', 'backup.js', 'notify.js', 'manifest.webmanifest', 'icon-192.png'];
const EXTRA_HOSTS = ['www.gstatic.com', 'fonts.gstatic.com', 'fonts.googleapis.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin !== location.origin && !EXTRA_HOSTS.includes(u.hostname)) return;
  e.respondWith(
    fetch(e.request)
      .then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
