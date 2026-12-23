// Asango çevrimdışı kabuk: önce internet, yoksa telefondaki kopya.
// Böylece eski sürüm takılı kalmaz; internet yokken de uygulama açılır.
// Veritabanı (Supabase) ve harita karoları burada saklanmaz.
const CACHE = 'asango-kabuk-v1';

// Kurulumda ana dosyalar hemen saklanır; böylece ilk açılıştan sonra
// internet olmasa da uygulama açılır.
const CORE = [
  '/', '/index.html', '/flutter_bootstrap.js', '/main.dart.js',
  '/manifest.json', '/favicon.png', '/icons/Icon-192.png',
  '/assets/AssetManifest.bin', '/assets/AssetManifest.bin.json',
  '/assets/FontManifest.json', '/assets/fonts/MaterialIcons-Regular.otf',
  '/assets/assets/geo/tr_adres.json',
  '/canvaskit/canvaskit.js', '/canvaskit/canvaskit.wasm',
  '/canvaskit/chromium/canvaskit.js', '/canvaskit/chromium/canvaskit.wasm',
];

async function precache() {
  const cache = await caches.open(CACHE);
  const list = [...CORE];
  try {
    const fm = await (await fetch('/assets/FontManifest.json', { cache: 'no-store' })).json();
    for (const f of fm) for (const x of f.fonts || []) list.push('/assets/' + x.asset);
  } catch (e) {}
  await Promise.all(list.map(async (u) => {
    try {
      const res = await fetch(u, { cache: 'no-store' });
      if (res.ok) await cache.put(u, res);
    } catch (e) {}
  }));
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().finally(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

function timeout(ms) {
  return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('.apk') || url.pathname.startsWith('/indir/')) return;
  // QR sayfaları her zaman canlı olmalı.
  if (url.pathname.startsWith('/a/') || url.pathname.startsWith('/r/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([fetch(req), timeout(15000)]);
      if (res && res.ok && res.type === 'basic') {
        // Uygulama sayfası adres parametresinden bağımsız saklanır.
        const key = req.mode === 'navigate' ? new Request(url.origin + url.pathname) : req;
        cache.put(key, res.clone()).catch(() => {});
      }
      return res;
    } catch (err) {
      const hit = (await cache.match(req, { ignoreSearch: true })) ||
        (req.mode === 'navigate' ? await cache.match(url.origin + '/') : undefined);
      if (hit) return hit;
      throw err;
    }
  })());
});
