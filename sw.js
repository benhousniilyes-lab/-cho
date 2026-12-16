// Service worker : garde une copie de l'appli sur le téléphone
// pour qu'Écho s'ouvre et se parcoure même sans réseau.
const CACHE = 'echo-v3';        // l'appli elle-même
const IMGS = 'echo-img';        // pochettes déjà vues
const DATA = 'echo-data';       // pages Jamendo et Deezer déjà ouvertes
const SHELL = ['./', 'index.html', 'icon.png', 'manifest.json'];
const KEEP = [CACHE, IMGS, DATA];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => !KEEP.includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Garde au plus « max » réponses dans un cache (les plus anciennes partent)
async function trim(name, max) {
  const c = await caches.open(name), keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}
const save = (name, req, res, max) => {
  if (!res || !(res.ok || res.type === 'opaque')) return;
  const copy = res.clone();
  caches.open(name).then(c => c.put(req, copy)).then(() => max && trim(name, max)).catch(() => {});
};
// Réseau d'abord, copie si pas de réseau
const networkFirst = (e, name, max) => e.respondWith(
  fetch(e.request).then(r => { save(name, e.request, r, max); return r; })
    .catch(() => caches.match(e.request).then(r => r || Response.error()))
);
// Copie d'abord (pour ce qui ne change pas : images, police)
const cacheFirst = (e, name, max) => e.respondWith(
  caches.match(e.request).then(r => r || fetch(e.request).then(res => { save(name, e.request, res, max); return res; }))
);

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || req.headers.has('range')) return;

  // Pages et fichiers de l'appli : réseau d'abord (pour avoir la dernière version), sinon la copie
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(req)
        .then(r => { save(CACHE, req, r); return r; })
        .catch(() => caches.match(req).then(r => r || caches.match('index.html')))
    );
    return;
  }
  const h = url.hostname;

  // Police d'écriture
  if (h.endsWith('googleapis.com') && url.pathname.startsWith('/css') || h.endsWith('gstatic.com')) return cacheFirst(e, CACHE);

  // Catalogue déjà parcouru : Jamendo et Deezer (sauf la recherche YouTube, qui a sa propre mémoire)
  if (h === 'api.jamendo.com' || h === 'api.deezer.com') return networkFirst(e, DATA, 300);

  // Pochettes (Jamendo, Deezer, YouTube)
  if (req.destination === 'image' && /jamendo\.com$|dzcdn\.net$|ytimg\.com$/.test(h)) return cacheFirst(e, IMGS, 600);

  // Le reste (musique en streaming, YouTube) passe directement par le réseau.
});
