'use strict';
// v38 «ريقلي الامر كامل بحيث يولي كيف التيك توك من الدخلة للخرجة في كل شي في الخفة»
// ضغط، CSS داخل الصفحة، كاش طويل للملفات بنسخة، بوسترات webp + كاش، تحضير الفيديو الجاي، تبديل المشغل، رجوع لنفس الفيديو، لايك تفاؤلي
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm'); const zlib = require('zlib'); const http = require('http');
const { startServer, tmp, KEY } = require('./harness');
const rd = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const app = rd('app.js'), sw = rd('sw.js'), css = rd('app.css'), html = rd('index.html');
const raw = (port, p, enc, headers = {}) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port, path: p, headers: { ...(enc ? { 'accept-encoding': enc } : {}), ...headers } }, (r) => { const b = []; r.on('data', (d) => b.push(d)); r.on('end', () => res({ status: r.statusCode, h: r.headers, body: Buffer.concat(b) })); }).on('error', rej); });

test('server: brotli/gzip for feed, JS, CSS, seed; identity without accept-encoding; Vary set; content stays the same', async () => {
  const dir = tmp('rz-light-'); fs.copyFileSync(path.join(__dirname, '../data/cache.json'), path.join(dir, 'cache.json'));
  const s = startServer(8951, dir); await s.ready();
  try {
    const plain = await raw(8951, '/api/feed?tab=videos', '', { 'x-vote-key': KEY }); assert.equal(plain.h['content-encoding'], undefined);
    const br = await raw(8951, '/api/feed?tab=videos', 'gzip, deflate, br', { 'x-vote-key': KEY }); assert.equal(br.h['content-encoding'], 'br'); assert.match(br.h.vary || '', /Accept-Encoding/);
    assert.deepStrictEqual(JSON.parse(zlib.brotliDecompressSync(br.body)), JSON.parse(plain.body)); assert.ok(br.body.length * 3 < plain.body.length, `ratio ${plain.body.length}/${br.body.length}`);
    const gz = await raw(8951, '/app.js?v=38', 'gzip'); assert.equal(gz.h['content-encoding'], 'gzip'); assert.equal(String(zlib.gunzipSync(gz.body)), app);
    assert.match(gz.h['cache-control'], /max-age=31536000, immutable/, 'versioned assets are immutable');
    const seed = await raw(8951, '/seed.json', 'br'); assert.equal(seed.h['content-encoding'], 'br'); assert.ok(Array.isArray(JSON.parse(zlib.brotliDecompressSync(seed.body)).videos));
    const small = await raw(8951, '/healthz', 'br'); assert.equal(small.h['content-encoding'], undefined, 'tiny bodies are not compressed');
    const png = await raw(8951, '/icons/icon-192.png', 'br'); assert.equal(png.h['content-encoding'], undefined, 'images are not recompressed');
  } finally { await s.stop(); }
});
test('server: index.html is served with app.css inlined (no render-blocking stylesheet request), no-cache; sw.js no-cache', async () => {
  const dir = tmp('rz-light2-'); const s = startServer(8952, dir); await s.ready();
  try {
    const r = await raw(8952, '/', 'br'); const h = String(zlib.brotliDecompressSync(r.body));
    assert.match(r.h['cache-control'], /no-cache/);
    assert.ok(h.includes('<style data-v="38">') && h.includes('.feed{position:fixed') && !h.includes('<link rel="stylesheet" href="/app.css'), 'css inlined');
    assert.ok(h.includes('<script src="/app.js?v=38" defer></script>'), 'scripts stay deferred');
    const w = await raw(8952, '/sw.js', ''); assert.match(w.h['cache-control'], /no-cache/);
    const c = await raw(8952, '/app.css?v=38', ''); assert.equal(String(c.body), css, 'app.css still served (service worker precache)');
  } finally { await s.stop(); }
});
test('no unload/beforeunload handlers (keeps the back/forward cache eligible); position saved on pagehide and when hidden', () => {
  assert.ok(!/addEventListener\('(before)?unload'/.test(app) && !/onbeforeunload|onunload/.test(app));
  assert.ok(app.includes("addEventListener('pagehide', () => saveResume());"));
  const v = app.match(/document\.addEventListener\('visibilitychange', \(\) => \{\n  if \(document\.hidden\)[\s\S]*?\n\}\);/)[0];
  assert.ok(/S\._wasPlaying = st === 1 \|\| st === 3; pauseActive\(\); saveResume\(\)/.test(v), 'hidden: pause + save');
  assert.ok(/if \(S\._wasPlaying && S\.tab === 'videos' && S\.active && !S\.sheet\) \{ try \{ S\.active\.p\.playVideo\(\)/.test(v), 'visible again: resume only if it was playing');
});
function resumeBox(store = {}, key = '', authed = false) {
  const m = new Map(Object.entries(store)); const localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  const ctx = { localStorage, JSON, Date, Math, S: { meta: { authed } }, storedKey: () => key };
  ctx.LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } } };
  const a = app.indexOf("const RESUME_KEY"), b = app.indexOf('// فتح التطبيق من جديد'), c = app.indexOf('function loadResume'), d = app.indexOf('\n}', c) + 2;
  vm.createContext(ctx); vm.runInContext(app.slice(a, b) + app.slice(c, d) + '\nthis.loadResume=loadResume;', ctx); return ctx;
}
test('loadResume: < 3 h only, keeps the second, needs the matching item, a key-only bot item is dropped when the key is gone', () => {
  const it = { key: 'youtube:abc', kind: 'video', platform: 'youtube', id: 'abc' };
  const ok = resumeBox({ 'rilzat:resume': JSON.stringify({ key: it.key, t: 42.7, ts: Date.now() - 60e3, item: it }) }).loadResume(); assert.equal(ok.key, it.key); assert.equal(ok.t, 42.7); assert.equal(ok.item.id, 'abc');
  assert.equal(resumeBox({ 'rilzat:resume': JSON.stringify({ key: it.key, t: 1, ts: Date.now() - 4 * 3600e3, item: it }) }).loadResume(), null, 'older than 3 h');
  assert.equal(resumeBox({ 'rilzat:resume': JSON.stringify({ key: it.key, t: 1, ts: Date.now() + 3600e3 }) }).loadResume(), null, 'future');
  for (const bad of ['{', 'null', '[]', JSON.stringify({ t: 1, ts: Date.now() })]) assert.equal(resumeBox({ 'rilzat:resume': bad }).loadResume(), null);
  assert.equal(resumeBox({ 'rilzat:resume': JSON.stringify({ key: it.key, t: 1, ts: Date.now(), item: { ...it, key: 'other' } }) }).loadResume().item, null, 'item must match the key');
  const bot = { key: 'tiktok:https://www.tiktok.com/@a/video/1', kind: 'video', platform: 'tiktok', verifiedBy: 'bot' };
  assert.equal(resumeBox({ 'rilzat:resume': JSON.stringify({ key: bot.key, t: 0, ts: Date.now(), item: bot }) }, '').loadResume(), null, 'key removed → no private reel');
  assert.ok(resumeBox({ 'rilzat:resume': JSON.stringify({ key: bot.key, t: 0, ts: Date.now(), item: bot }) }, 'K').loadResume());
  assert.equal(resumeBox({ 'rilzat:resume': JSON.stringify({ key: it.key, t: 1e9, ts: Date.now() }) }).loadResume().t, 36000, 'clamped');
});
function filt(items, seen, resume, extra = {}) {
  const ctx = { S: { items: { videos: items, news: [] }, domain: 'all', topic: null, pin: null, resume, ...extra }, badIds: () => ({}), topicOk: () => true, isSeen: (i) => seen.includes(i.key) };
  vm.createContext(ctx); vm.runInContext(app.match(/function filtered\(tab = S\.tab, ignoreSeen = false\) \{[\s\S]*?\n\}/)[0] + '\nthis.f=filtered;', ctx); return ctx.f('videos').map((x) => x.key);
}
test('filtered: the card you left comes first, even if seen; injected from the saved item when the fresh feed hides it; other seen items stay hidden', () => {
  const v = (k) => ({ key: k, kind: 'video', platform: 'youtube', domain: 'biz' });
  const items = [v('a'), v('b'), v('c'), v('d')];
  assert.deepStrictEqual(filt(items, ['c', 'b'], { key: 'c' }), ['c', 'a', 'd']);
  assert.deepStrictEqual(filt(items, [], null), ['a', 'b', 'c', 'd']);
  assert.deepStrictEqual(filt(items, ['a'], { key: 'z', item: v('z') }), ['z', 'b', 'c', 'd'], 'missing → saved item first');
  assert.deepStrictEqual(filt(items, ['a'], { key: 'z', item: v('z') }, { domain: 'ecom' }), [], 'domain filter respected (no injection)');
  assert.ok(app.includes("if (S.resume && it.key !== S.resume.key) { S.resume = null; S.resumeAt = null; }"), 'pin released once the user swipes away');
  assert.ok(/if \(S\.resume === undefined\) \{ S\.resume = loadResume\(\)/.test(app), 'read once at boot');
  assert.ok(/const rs = S\.resumeAt && S\.resumeAt\.key === it\.key \? S\.resumeAt\.t : 0;/.test(app) && app.includes('loadVideoById(rs ? { videoId: it.id, startSeconds: rs } : it.id)'), 'same second');
});
test('posters: shorts use webp (≈45% lighter) with oar2.jpg then hqdefault.jpg fallbacks; preload uses the same URL', () => {
  assert.ok(app.includes('const posterUrl = (x) => (x.short ? `https://i.ytimg.com/vi_webp/${x.id}/oar2.webp` : `https://i.ytimg.com/vi/${x.id}/hqdefault.jpg`);'));
  assert.ok(app.includes('data-fall="${fall || fall2}"${fall ? ` data-fall2="${fall2}"` : \'\'}'));
  assert.ok(app.includes('im.src = posterUrl(x);'));
  const h = app.match(/document\.addEventListener\('error', \(e\) => \{[^\n]*/)[0];
  const ctx = {}; vm.createContext(ctx); vm.runInContext('let H; const document={addEventListener:(n,f)=>{H=f}};' + h + ';this.H=H;', ctx);
  const img = { tagName: 'IMG', dataset: { fall: 'J', fall2: 'Q' }, src: 'W' };
  ctx.H({ target: img }); assert.equal(img.src, 'J'); ctx.H({ target: img }); assert.equal(img.src, 'Q'); ctx.H({ target: img }); assert.equal(img.src, 'Q', 'stops');
});
test('service worker: YouTube posters cache-first via CORS (not opaque), capped at 150, only poster URLs', () => {
  assert.ok(/const IMG = 'rilzat-img', IMG_MAX = 150/.test(sw) && sw.includes("fetch(req.url, { mode: 'cors', credentials: 'omit' })"));
  const i0 = sw.indexOf('/^\\/vi(_webp)'), i1 = sw.indexOf('.test(u.pathname)', i0); const re = new RegExp(sw.slice(i0 + 1, i1 - 1));
  assert.ok(re.test('/vi_webp/abcdefghijk/oar2.webp') && re.test('/vi/abcdefghijk/hqdefault.jpg') && !re.test('/vi/abc/maxresdefault.jpg') && !re.test('/an_webp/x/y.webp'));
  assert.ok(sw.indexOf("u.origin === 'https://i.ytimg.com'") < sw.indexOf('if (u.origin !== location.origin) return;'));
  assert.match(fs.readFileSync(path.join(__dirname, '../lib/guard.js'), 'utf8'), /connect-src 'self' https:\/\/i\.ytimg\.com/);
});
test('next video is pre-buffered (muted load in the hidden player, paused by onState); Data Saver only cues; players recycled after 18 videos', () => {
  const pn = app.match(/function preloadNow\(n\) \{[\s\S]*?\n\}/)[0];
  assert.ok(/S\._preT = setTimeout\(\(\) => \{ if \(S\.idx === at\) preloadNow\(n\); \}, 650\)/.test(app), 'fast swipes skip pre-buffer');
  assert.ok(/Q\.p\.mute\(\); if \(saveData\(\)\) Q\.p\.cueVideoById\(n\.id\); else Q\.p\.loadVideoById\(n\.id\);/.test(pn));
  assert.ok(app.includes("if (P !== S.active) { if (st === 1) { try { P.p.pauseVideo(); } catch {} } return; }"), 'hidden player never keeps playing');
  assert.ok(/const RECYCLE_N = 18/.test(app) && /function recyclePlayer\(Q\) \{\n  if \(S\._rec \|\| Q === S\.active\) return;/.test(app), 'never recycles the active player');
  assert.ok(app.includes('Q.p.destroy()') && app.includes('Q.wrap.remove()'));
});
test('swipe: loadNear only on card change, scrollend activates immediately (90 ms timer kept as fallback)', () => {
  assert.ok(app.includes("$('#feed').addEventListener('scrollend', () => { clearTimeout(scT); settle(); }, { passive: true });"));
  assert.ok(app.includes('scT = setTimeout(settle, 90);'));
});
test('taps: touch-action manipulation on every control; like is optimistic (instant), rolled back on failure; transform-only pop; light haptic', () => {
  assert.ok(/button,a,\[data-act\]\{touch-action:manipulation\}/.test(css));
  assert.ok(/@keyframes likepop\{40%\{transform:scale\(1\.28\)\}100%\{transform:scale\(1\)\}\}/.test(css));
  const v = app.match(/async function vote\(key, v, reason\) \{[\s\S]*?\n\}/)[0];
  assert.ok(v.indexOf('applyVoteUi(key, send === \'clear\' ? null : send); haptic();') < v.indexOf("await api('/api/feedback'"), 'UI first');
  assert.ok(/catch \(e\) \{\n    applyVoteUi\(key, prevVote\);/.test(v), 'rollback');
  assert.ok(/navigator\.vibrate\(8\)/.test(app) && /prefers-reduced-motion: reduce/.test(app));
});
