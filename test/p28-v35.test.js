'use strict';
// v35: «حاب الفيديوهات ماتبقاش تتعاود، ديما الجديد» — شفتو ما يرجعش، الأجدد أولا، فيديو واحد برك، بطاقة نهاية
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const FR = require('../lib/fresh');
const { startServer, tmp, KEY, chansOf } = require('./harness');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const rd = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');

test('canonId: one id per video whatever the key/url form; server and client functions agree', () => {
  const cases = [
    [{ platform: 'youtube', id: 'dQw4w9WgXcQ', key: 'youtube:dQw4w9WgXcQ' }, 'youtube:dQw4w9WgXcQ'],
    [{ platform: 'youtube', id: 'x', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', key: 'k1' }, 'youtube:dQw4w9WgXcQ'],
    [{ platform: 'youtube', url: 'https://youtu.be/dQw4w9WgXcQ?si=1' }, 'youtube:dQw4w9WgXcQ'],
    [{ platform: 'youtube', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' }, 'youtube:dQw4w9WgXcQ'],
    [{ platform: 'tiktok', url: 'https://www.tiktok.com/@a/video/7711441873189031189' }, 'tiktok:7711441873189031189'],
    [{ platform: 'tiktok', url: 'https://www.tiktok.com/@b/video/7711441873189031189', key: 'other' }, 'tiktok:7711441873189031189'],
    [{ platform: 'instagram', url: 'https://www.instagram.com/reel/Cabcde12345/' }, 'instagram:Cabcde12345'],
    [{ platform: 'facebook', url: 'https://www.facebook.com/reel/1234567890' }, 'facebook:1234567890'],
    [{ platform: 'facebook', url: 'https://www.facebook.com/watch/?v=9876543210' }, 'facebook:9876543210'],
    [{ platform: 'facebook', url: 'https://www.facebook.com/page.x/videos/555666777/' }, 'facebook:555666777'],
    [{ key: 'news:https://x.test/a' }, 'news:https://x.test/a'],
  ];
  const a = app.indexOf('function cidOf(it)'), b = app.indexOf('// مخزن مضغوط'); assert.ok(a > 0 && b > a);
  const ctx = {}; vm.createContext(ctx); vm.runInContext(app.slice(a, b) + ';this.cidOf=cidOf;', ctx);
  for (const [it, want] of cases) { assert.strictEqual(FR.canonId(it), want, JSON.stringify(it)); assert.strictEqual(ctx.cidOf(it), want, 'client ' + JSON.stringify(it)); }
});

test('dedupeById keeps one copy (first position, but the one with «علاش يفيدك»/curated wins)', () => {
  const l = [{ platform: 'youtube', id: 'aaaaaaaaaa1', domain: 'cam', key: 'youtube:aaaaaaaaaa1' }, { platform: 'youtube', id: 'bbbbbbbbbb2', domain: 'biz', key: 'youtube:bbbbbbbbbb2' },
    { platform: 'youtube', id: 'aaaaaaaaaa1', domain: 'biz', key: 'youtube:aaaaaaaaaa1', why: 'x' }, { platform: 'youtube', url: 'https://youtu.be/bbbbbbbbbb2', domain: 'cam' }];
  const o = FR.dedupeById(l); assert.strictEqual(o.length, 2);
  assert.strictEqual(o[0].why, 'x', 'better copy replaces in place'); assert.strictEqual(o[0].domain, 'biz'); assert.strictEqual(o[1].domain, 'biz');
});

test('seenSet: flagged view signals or ≥2 s watched count; a quick unflagged skip does not; saves/votes never count', () => {
  const s = FR.seenSet([{ key: 'a', type: 'skip', ms: 100, seen: true }, { key: 'b', type: 'skip', ms: 100 }, { key: 'c', type: 'watch', ms: 2500 }, { key: 'd', type: 'watch', ms: 1500 }, { key: 'e', type: 'save', ms: 9999, seen: true }, { key: 'f', type: 'complete', ms: 0, seen: true }]);
  assert.deepStrictEqual([...s].sort(), ['a', 'c', 'f']);
});

test('freshOrder: newest 6-hour window first; the old ranking only orders inside a window; undated last', () => {
  const H = 3600e3, now = Date.parse('2026-12-08T12:00:00Z'); const at = (h) => new Date(now - h * H).toISOString();
  const ranked = [{ id: 'old-best', published: at(70) }, { id: 'new-2', published: at(1.0) }, { id: 'nodate' }, { id: 'new-1', published: at(0.5) }, { id: 'mid', published: at(30) }, { id: 'new-3', published: at(2.0) }];
  const o = FR.freshOrder(ranked, 6 * H).map((x) => x.id);
  const w = (id) => Math.floor(Date.parse(ranked.find((x) => x.id === id).published) / (6 * H));
  assert.ok(w('new-1') === w('new-2') && w('new-2') === w('new-3'), 'fixture: same window'); // (guards against a window edge in the fixture)
  assert.deepStrictEqual(o, ['new-2', 'new-1', 'new-3', 'mid', 'old-best', 'nodate']);
  assert.deepStrictEqual(FR.freshOrder([{ id: 'x', published: '2026-12-07' }, { id: 'y', published: '2026-12-08' }]).map((x) => x.id), ['y', 'x'], 'date-only values work');
});

test('server: /api/feed is newest-first, one copy per video across domains, and hides what the signals say was seen (synced device-to-device)', async () => {
  const dir = tmp('rilzat-p28-'); const cam = chansOf('cam'); const fin = chansOf('fin'); assert.ok(cam.length >= 2 && fin.length >= 1);
  const H = 3600e3, now = Date.now(); const at = (h) => new Date(now - h * H).toISOString();
  const v = (id, ch, dom, h, extra = {}) => ({ platform: 'youtube', id, title: 'Test video ' + id, channel: 'Ch ' + ch, channelId: ch, domain: dom, published: at(h), duration: 600, short: false, stats: {}, ...extra });
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [v('aaaaaaaaaa1', cam[0], 'cam', 100), v('aaaaaaaaaa2', cam[1], 'cam', 2), v('aaaaaaaaaa3', fin[0], 'fin', 50), v('aaaaaaaaaa4', cam[0], 'cam', 20), v('aaaaaaaaaa2', fin[0], 'fin', 2)], news: [], videosAt: at(0), newsAt: at(0), errors: [] }));
  const s = startServer(8866, dir); const H1 = { 'x-vote-key': KEY };
  try {
    await s.ready();
    let f = (await s.call('/api/feed?tab=videos', { headers: H1 })).body;
    assert.deepStrictEqual(f.map((x) => x.id), ['aaaaaaaaaa2', 'aaaaaaaaaa4', 'aaaaaaaaaa3', 'aaaaaaaaaa1'], 'newest first; the video in two domains appears once');
    assert.ok(f.every((x) => x.cid === 'youtube:' + x.id), 'feed items carry their canonical id');
    // a quick unflagged skip (< 2 s, not swiped past) does not hide
    assert.strictEqual((await s.post(H1, '/api/signal', { key: f[0].key, type: 'skip', ms: 300 })).body.ok, true);
    assert.strictEqual((await s.call('/api/feed?tab=videos', { headers: H1 })).body.length, 4);
    // flagged skip (swiped past) and a ≥2 s watch hide them for every device using the same key
    await s.post(H1, '/api/signal', { key: f[0].key, type: 'skip', ms: 300, seen: true });
    await s.post(H1, '/api/signal', { key: f[1].key, type: 'watch', ms: 4000, pct: 0.2 });
    f = (await s.call('/api/feed?tab=videos', { headers: H1 })).body;
    assert.deepStrictEqual(f.map((x) => x.id), ['aaaaaaaaaa3', 'aaaaaaaaaa1']);
    // a later quick revisit must not un-see it
    await s.post(H1, '/api/signal', { key: 'youtube:aaaaaaaaaa2', type: 'skip', ms: 50 });
    assert.ok(!(await s.call('/api/feed?tab=videos', { headers: H1 })).body.some((x) => x.id === 'aaaaaaaaaa2'));
    // the public (no key) feed is not personal: seen state never leaks or applies
    const pub = (await s.call('/api/feed?tab=videos')).body; assert.ok(Array.isArray(pub));
    // a save signal never marks seen; signal shape stays compatible (extra field only)
    await s.post(H1, '/api/signal', { key: 'youtube:aaaaaaaaaa3', type: 'save', seen: true });
    assert.ok((await s.call('/api/feed?tab=videos', { headers: H1 })).body.some((x) => x.id === 'aaaaaaaaaa3'));
    // everything seen => empty feed, no recycling
    await s.post(H1, '/api/signal', { key: 'youtube:aaaaaaaaaa3', type: 'watch', ms: 9000, seen: true });
    await s.post(H1, '/api/signal', { key: 'youtube:aaaaaaaaaa1', type: 'complete', ms: 9000, pct: 1 });
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos', { headers: H1 })).body, [], 'all seen: nothing comes back');
  } finally { await s.stop(); }
});

test('server: halal/politics/corporate rules still run before freshness (a fresh blocked video never appears)', async () => {
  const dir = tmp('rilzat-p28b-'); const cam = chansOf('cam');
  const at = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const v = (id, title, h) => ({ platform: 'youtube', id, title, channel: 'Ch', channelId: cam[0], domain: 'cam', published: at(h), duration: 600, short: false, stats: {} });
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [v('bbbbbbbbbb1', 'Leverage trading with CFD forex 1:500 profits guaranteed', 0.2), v('bbbbbbbbbb2', 'نتائج الانتخابات الرئاسية والبرلمان الجديد', 0.3), v('bbbbbbbbbb3', 'CCTV camera installation guide step by step', 9)], news: [], videosAt: at(0), newsAt: at(0), errors: [] }));
  const s = startServer(8867, dir);
  try { await s.ready(); const f = (await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': KEY } })).body; assert.deepStrictEqual(f.map((x) => x.id), ['bbbbbbbbbb3']); } finally { await s.stop(); }
});

test('client seen store: compact, capped, expires, survives restart (vm)', () => {
  const a = app.indexOf('// مخزن مضغوط'), b = app.indexOf('function watchStart');
  const store = new Map(); const ls = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const mkCtx = () => { const c = { S: { watch: null }, plainObj: (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {}), cidOf: (it) => it.key, setTimeout, clearTimeout, Date, Math, Number, Object, Map, JSON, addEventListener() {}, document: { addEventListener() {}, hidden: false } };
    c.LS = { get: (k, d) => { try { const v = ls.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => ls.setItem(k, JSON.stringify(v)) };
    vm.createContext(c); vm.runInContext(app.slice(a, b) + ';this.api={SEEN2,markSeen,isSeen,saveSeen2,SEEN2_MAX,SEEN2_DAYS};', c); return c.api; };
  const x = mkCtx(); assert.strictEqual(x.markSeen({ key: 'youtube:aaaaaaaaaaa' }), true); assert.strictEqual(x.markSeen({ key: 'youtube:aaaaaaaaaaa' }), false, 'second time is not new');
  assert.strictEqual(x.markSeen({ kind: 'news', key: 'news:u' }), false, 'news are never "seen"');
  x.saveSeen2(); const raw = JSON.parse(store.get('rilzat:seen2')); assert.deepStrictEqual(Object.keys(raw), ['youtube:aaaaaaaaaaa']); assert.ok(Number.isInteger(raw['youtube:aaaaaaaaaaa']), 'compact: id -> day number');
  const y = mkCtx(); assert.ok(y.isSeen({ key: 'youtube:aaaaaaaaaaa' }), 'survives a restart');
  const day = Math.floor(Date.now() / 864e5); const big = {}; for (let i = 0; i < 2600; i++) big['youtube:v' + i] = day - (i % 5); big['youtube:old'] = day - 400; big['bad'] = 'x';
  store.set('rilzat:seen2', JSON.stringify(big)); const z = mkCtx(); assert.ok(!z.isSeen({ key: 'youtube:old' }) && !z.isSeen({ key: 'bad' }), 'expired and malformed entries dropped on load');
  z.saveSeen2(); assert.ok(Object.keys(JSON.parse(store.get('rilzat:seen2'))).length <= z.SEEN2_MAX, 'capped');
  store.set('rilzat:seen2', '{'); assert.strictEqual(mkCtx().SEEN2.size, 0, 'corrupt storage = empty, no crash');
});

test('client wiring: seen = active ≥2 s or swiped past; filtered() drops seen; snapshot never keeps them; refresh never recycles old items', () => {
  assert.ok(app.includes('SEEN_MS = 2000'));
  assert.ok(app.includes("S.timers.seen = setTimeout(() => { if (S.watch && S.watch.it === it && !document.hidden) markSeen(it); }, SEEN_MS)"), '2 s active');
  assert.ok(/function watchEnd\(swiped = false\) \{[\s\S]*?if \(swiped\) markSeen\(w\.it\);[\s\S]*?seen: true/.test(app), 'swipe = seen, flag sent to the server');
  assert.ok(app.includes('watchEnd(true);\n  const prevEl = slideEl(S.idx);'), 'moving to another card is a swipe');
  assert.ok(app.includes('for (let j = prevI + 1; j < i; j++) markSeen(S.list[j])'), 'fast flick over several cards marks them');
  assert.ok(app.includes("markSeen(w.it); signal(again ? 'rewatch' : 'complete'"), 'finished = seen');
  assert.ok(/function filtered\([^)]*ignoreSeen = false\)[\s\S]*?\(tab !== 'videos' \|\| ignoreSeen \|\| i\.key === S\.pin \|\| i\.key === rk \|\| !isSeen\(i\)\)/.test(app));
  assert.ok(app.includes('const vids = S.items.videos.filter((x) => !isSeen(x));') && app.includes('o.videos = o.videos.filter((x) => !isSeen(x)); if (!o.videos.length) return null;'), 'v34 saved feed is cleaned on save and on load');
  assert.ok(app.includes('!seen.has(x.key) && !isSeen(x)'), 'refreshUpcoming skips seen');
  assert.ok(app.includes('inList.has(x.key)'), 'old items from the previous feed are not re-appended');
  assert.ok(app.includes("replaceTail(filtered('videos').filter((x) => x.key !== cur))"), 'fresh newest items go right after the current card');
  assert.ok(app.includes("S.pin = key"), 'opening a seen video by hand from saved still works');
  assert.ok(!app.includes("'rilzat:seen2'") || !/repairApp[\s\S]{0,400}rilzat:seen2/.test(app), 'repair does not forget what was seen');
});

test('end card: honest, in Darija, only when every unseen video is watched; refresh button fetches real data only', () => {
  const html = rd('index.html'), css = rd('app.css');
  assert.ok(/id="endcard" class="slide endcard hidden"/.test(html) && html.includes('شفت الجديد كامل') && html.includes('data-act="end-refresh"'));
  assert.ok(app.includes("filtered('videos', true).length) { box.innerHTML = ''; updateEnd();"), 'all seen => end card alone, not the «ما كاين» message');
  assert.ok(/function endRefresh\(btn\)[\s\S]*?loadFeeds\(Date\.now\(\), 1\)[\s\S]*?ما كاينش جديد دركا[\s\S]*?renderFeed\(\)/.test(app), 'no fake refill: toast when nothing new');
  assert.ok(app.includes('case \'end-refresh\': endRefresh(b)') && app.includes('function onEndCard()'));
  assert.ok(/i >= S\.list\.length && S\.list\.length && maxIdx\(\) >= i\) \{ onEndCard\(\)/.test(app) && app.includes('i > maxIdx()'), 'reachable by swipe and auto-next');
  assert.ok(/\.endcard\{/.test(css));
  assert.ok(!/recycle|shuffle|Math\.random/i.test(app.slice(app.indexOf('function renderFeed'), app.indexOf('async function refreshUpcoming'))), 'nothing recycles old videos');
});

test('v35 everywhere', () => {
  const sw = rd('sw.js'), html = rd('index.html');
  assert.ok(app.includes("const APP_V = 'v38'") && app.includes('ريلزات v38') && /const V = 'rilzat-v38'/.test(sw));
  for (const f of ['app.css', 'app.js', 'waste.js']) assert.ok(html.includes(`/${f}?v=38`) && sw.includes(`/${f}?v=38`), f);
});

test('issue #44: a seen video stays seen when a later view signal replaces the old one, including rewatch (server VIEW = lib/fresh VIEW)', async () => {
  const dir = tmp('rilzat-p28c-'); const cam = chansOf('cam');
  const v = (id) => ({ platform: 'youtube', id, title: 'CCTV guide ' + id, channel: 'c', channelId: cam[0], domain: 'cam', published: new Date().toISOString(), duration: 60, short: true, stats: {} });
  const ids = ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3', 'aaaaaaaaaa4', 'aaaaaaaaaa5'];
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: ids.map(v), news: [] }));
  const s = startServer(8868, dir); const H = { 'x-vote-key': KEY };
  const feed = async () => (await s.call('/api/feed?tab=videos', { headers: H })).body.map((x) => x.id);
  const sig = (id, type, ms, seen) => s.post(H, '/api/signal', { key: 'youtube:' + id, type, ms, ...(seen ? { seen: true } : {}) });
  try {
    await s.ready();
    await sig(ids[0], 'rewatch', 50, true); await sig(ids[0], 'rewatch', 50);     // second rewatch without flag
    await sig(ids[1], 'rewatch', 5000); await sig(ids[1], 'rewatch', 50);         // long rewatch, then short one
    await sig(ids[2], 'complete', 5000); await sig(ids[2], 'rewatch', 50);        // complete then rewatch
    await sig(ids[3], 'rewatch', 3000); await sig(ids[3], 'skip', 50);            // rewatch then quick skip
    await sig(ids[4], 'rewatch', 50); await sig(ids[4], 'rewatch', 50);           // never seen: stays visible
    assert.deepStrictEqual(await feed(), [ids[4]]);
  } finally { await s.stop(); }
});
