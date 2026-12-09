// Service worker: aplikacija se može instalirati i radi bez interneta.
// Sve datoteke aplikacije poslužuju se iz spremljene kopije, pa je učitana verzija stalna.
// Novu verziju aplikacija sama ponudi pri pokretanju (version.json) i tek na „Učitaj” obriše kopiju.
// version.json se uvijek čita s mreže.
// Pozivi na GitHub i Claude API nikad se ne spremaju.
const CACHE = 'moje-financije-app';
const CORE = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'js/version.js', 'js/backup.js', 'js/files.js', 'js/icons.js', 'js/meters.js', 'js/app.js', 'js/features.js', 'js/categories.js', 'js/parse.js', 'js/pdflines.js', 'js/store.js', 'js/receipts.js', 'js/ocr.js',
  'vendor/chart.umd.min.js', 'vendor/chartjs-chart-sankey.min.js', 'vendor/pdf.min.mjs',
  'vendor/fonts/inter-latin-wght-normal.woff2', 'vendor/fonts/inter-latin-ext-wght-normal.woff2', 'vendor/fonts/manrope-latin-wght-normal.woff2', 'vendor/fonts/manrope-latin-ext-wght-normal.woff2', 'vendor/fonts/space-grotesk-latin-wght-normal.woff2', 'vendor/fonts/space-grotesk-latin-ext-wght-normal.woff2'];

self.addEventListener('install', (e) => {
  // Spremaju se samo datoteke koje još nisu spremljene: učitana verzija se ne mijenja dok korisnik ne odabere „Učitaj novu verziju”.
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    for (const u of CORE) {
      if (await c.match(u)) continue;
      try { const res = await fetch(new Request(u, { cache: 'reload' })); if (res.ok) await c.put(u, res); } catch (err) {}
    }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'moje-financije-dijeljeno').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
  if (url.pathname.endsWith('/version.json')) return; // uvijek s mreže
  // Prvo spremljena kopija; ako je nema (prvo pokretanje ili nakon „Učitaj novu verziju”), s mreže pa spremi.
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request.url.split('?')[0], copy)); }
    return res;
  }).catch(() => caches.match('index.html'))));
});
