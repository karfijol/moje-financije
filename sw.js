// Service worker: aplikacija se može instalirati i radi bez interneta.
// Kod aplikacije: prvo mreža (da se nove verzije odmah vide), pa spremljena kopija.
// Velike biblioteke (pdf.js, OCR, rječnik): iz spremljene kopije.
// Pozivi na GitHub i Claude API nikad se ne spremaju.
const CACHE = 'moje-financije-v7';
const CORE = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'js/app.js', 'js/features.js', 'js/categories.js', 'js/parse.js', 'js/pdflines.js', 'js/store.js', 'js/receipts.js', 'js/ocr.js',
  'vendor/chart.umd.min.js', 'vendor/chartjs-chart-sankey.min.js', 'vendor/pdf.min.mjs'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Dijeljenje slike/PDF-a računa iz druge aplikacije (Android): spremi datoteku i otvori aplikaciju.
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share')) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData();
        const f = fd.get('racun');
        if (f && f.size) {
          const c = await caches.open('moje-financije-dijeljeno');
          await c.put('dijeljeni-racun', new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'racun') } }));
        }
      } catch (err) {}
      return Response.redirect(new URL('./?akcija=dijeljeno', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/vendor/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))));
});
