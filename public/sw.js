// ريلزات — service worker (بدّل الرقم كي تبدل الواجهة)
// التثبيت يجيب الملفات من السيرفر مباشرة (cache:'reload') باش ما يدخلش index.html قديم من كاش المتصفح (max-age=300) ويبقى التطبيق عالق في نسخة قديمة
const V = 'rilzat-v32';
const SHELL = ['/', '/index.html', '/app.css?v=32', '/app.js?v=32', '/waste.js?v=32', '/manifest.json', '/icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('rilzat-') && k !== V && k !== 'rilzat-fonts').map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') { // الخط: كاش أولا
    e.respondWith(caches.open('rilzat-fonts').then((c) => c.match(req).then((m) => m || fetch(req).then((r) => { c.put(req, r.clone()); return r; }))));
    return;
  }
  if (u.origin !== location.origin) return;
  // API responses may contain owner data. Never persist them in CacheStorage or reuse them for another session.
  // The app has an explicit feed snapshot path; API offline failures are always 503, not stale success.
  if (u.pathname.startsWith('/api/') || u.pathname === '/healthz') {
    if (u.pathname === '/healthz') return;
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => new Response('{"ok":false,"error":"offline"}', { status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })));
    return;
  }
  if (req.mode === 'navigate') { // الصفحة: من الكاش فورا (باش تبان شاشة البداية حتى كي السيرفر راقد)
    e.respondWith(caches.match('/index.html').then((m) => m || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req).then((m) => m || fetch(req)));
});
