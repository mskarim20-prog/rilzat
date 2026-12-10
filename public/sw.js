// ريلزات — service worker (بدّل الرقم كي تبدل الواجهة)
// v34: بلا خط من قوقل، الكاش القديم تاع الخط (rilzat-fonts) يتمسح
// التثبيت يجيب الملفات من السيرفر مباشرة (cache:'reload') باش ما يدخلش index.html قديم من كاش المتصفح (max-age=300) ويبقى التطبيق عالق في نسخة قديمة
const V = 'rilzat-v38';
const SHELL = ['/', '/index.html', '/app.css?v=38', '/app.js?v=38', '/waste.js?v=38', '/manifest.json', '/icons/icon-192.png', '/seed.json'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
const IMG = 'rilzat-img', IMG_MAX = 150; // v38: بوسترات يوتيوب (i.ytimg.com يرجع max-age=300 برك): نخلّيوهم في الجهاز باش الرجوع والسحب ما يعاودش يجيبهم
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== IMG).map((k) => caches.delete(k))))); self.clients.claim(); });
async function trimImg() { const c = await caches.open(IMG); const ks = await c.keys(); for (let i = 0; i < ks.length - IMG_MAX; i++) await c.delete(ks[i]); }
function poster(e, req) { // cache-first؛ نجيبوه بـCORS (i.ytimg.com يسمح) باش ما يكونش opaque (opaque ياكل مساحة كبيرة في الحصة)
  e.respondWith(caches.open(IMG).then(async (c) => { const m = await c.match(req.url); if (m) return m;
    try { const r = await fetch(req.url, { mode: 'cors', credentials: 'omit' }); if (r.ok) { await c.put(req.url, r.clone()); e.waitUntil(trimImg()); } return r; } catch { return fetch(req); } }));
}
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === 'https://i.ytimg.com' && req.destination === 'image' && /^\/vi(_webp)?\/[\w-]{6,20}\/(oar2|hqdefault)\.(jpg|webp)$/.test(u.pathname)) return poster(e, req);
  if (u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/') || u.pathname === '/healthz') { // الشبكة أولا، والكاش كي ما كانش نت
    if (u.pathname === '/healthz') return;
    e.respondWith(fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(V).then((ca) => ca.put(req, c)); } return r; }).catch(() => caches.match(req).then((m) => m || new Response('{"ok":false,"error":"offline"}', { status: 503, headers: { 'content-type': 'application/json' } }))));
    return;
  }
  if (u.pathname === '/seed.json') { // v37: لقطة عامة للفتح الفوري: من الكاش فورا (حتى كي السيرفر راقد)، وتتجدد في الخلفية كي يكون صاحي. ما نبدلوهاش بلقطة خاوية
    const fresh = fetch(req, { cache: 'no-store' }).then(async (r) => { if (r.ok) { const j = await r.clone().json().catch(() => null); if (j && Array.isArray(j.videos) && j.videos.length) { const ca = await caches.open(V); await ca.put(req, r.clone()); } } return r; });
    e.respondWith(caches.match(req).then((m) => { if (m) { e.waitUntil(fresh.catch(() => {})); return m; } return fresh; }));
    return;
  }
  if (req.mode === 'navigate') { // الصفحة: من الكاش فورا (باش تبان شاشة البداية حتى كي السيرفر راقد)
    e.respondWith(caches.match('/index.html').then((m) => m || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req).then((m) => m || fetch(req)));
});
