'use strict';
// v37 «حاب حدما ندخل يجيني»: التطبيق يفتح فورا، ما يحبسش على شاشة «السيرفر يفيق» (Render المجاني يرقد).
// فيد محفوظ ← لقطة عامة /seed.json من كاش الجهاز ← (آخر حل) شاشة بسيطة بلا عد تنازلي. السيرفر يفيق في الخلفية، والإشارات/التصويتات تتحفظ وتتبعث بعدين.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const { startServer, tmp, KEY } = require('./harness');
const rd = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const app = rd('app.js'), sw = rd('sw.js'), html = rd('index.html'), css = rd('app.css');

test('no wake-screen wording / countdown anywhere in the client (boot never says the server is waking on a full screen)', () => {
  assert.ok(!/30 حتى 60/.test(app) && !/ديه 30/.test(app) && !/السيرفر قاعد يفيق/.test(app), 'old wake text gone');
  const boot = app.match(/async function boot\(\) \{[\s\S]*?\n\}/)[0];
  assert.ok(!/tm\.textContent = `\$\{s\}/.test(boot), 'no seconds counter');
  assert.ok(/نجيبو لك الفيد/.test(boot));
});
test('boot order: saved feed → /seed.json → only then the plain splash path; the server is never awaited before painting when a source exists', () => {
  const boot = app.match(/async function boot\(\) \{[\s\S]*?\n\}/)[0];
  const iSnap = boot.indexOf('paintSnap(snap, metaP)'), iSeed = boot.indexOf('loadSeed()'), iSeedPaint = boot.indexOf('paintSnap(seed, metaP)'), iWait = boot.indexOf('await metaP.then(');
  assert.ok(iSnap > 0 && iSeed > iSnap && iSeedPaint > iSeed && iWait > iSeedPaint, 'order');
  assert.ok(/paintSnap\(seed, metaP\)\) \{ clearInterval\(tick\); return refreshAfterSnap\(metaP\)/.test(boot), 'seed path refreshes in the background');
});
test('the snapshot lives 7 days; the splash is a last resort only', () => { assert.ok(/SNAP_MAX_AGE = 7 \* 864e5/.test(app)); });
test('non-blocking chip (small, not full-screen, no pointer events) instead of the wake toast; hidden attribute by default', () => {
  assert.ok(/id="wake-chip" class="wake-chip hidden"/.test(html));
  const c = css.match(/\.wake-chip\{[^}]*\}/)[0];
  assert.ok(/pointer-events:none/.test(c) && /position:fixed/.test(c) && !/inset:0|100vh|100vw/.test(c) && !/\bleft:|\bright:/.test(c));
  assert.ok(!/animation|@keyframes[^}]*wake-chip/.test(c));
});
test('retry: server still asleep → try again every 30 s (6 times), only while the app is visible', () => {
  const r = app.match(/function retryRefresh\(\) \{[^\n]*/)[0];
  assert.ok(/> 6/.test(r) && /30000/.test(r) && /document\.hidden/.test(r));
  assert.ok((app.match(/return retryRefresh\(\)/g) || []).length === 2);
});

// ---- SW: /seed.json cache-first + background refresh, never overwritten by an empty seed
test('service worker precaches /seed.json and answers it from cache first (works while the server sleeps)', () => {
  assert.ok(/const SHELL = \[[^\]]*'\/seed\.json'/.test(sw));
  const blk = sw.match(/if \(u\.pathname === '\/seed\.json'\) \{[\s\S]*?\n  \}/)[0];
  assert.ok(/caches\.match\(req\)\.then\(\(m\) => \{ if \(m\) \{ e\.waitUntil\(fresh/.test(blk), 'cache first, revalidate in background');
  assert.ok(/j\.videos\.length/.test(blk), 'an empty seed never replaces a good one');
  assert.ok(sw.indexOf("'/seed.json'") < sw.indexOf("req.mode === 'navigate'"));
});

// ---- server: /seed.json is the PUBLIC (anonymous) feed only
test('/seed.json: public videos only, no bot TikTok/IG/FB items, no votes, no secrets, small', async () => {
  const dir = tmp('rz-seed-'); fs.copyFileSync(path.join(__dirname, '../data/cache.json'), path.join(dir, 'cache.json'));
  const bot = { items: [{ platform: 'tiktok', id: '7711441873189031189', url: 'https://www.tiktok.com/@ilyesderradji/video/7711441873189031189', account: '@ilyesderradji', author: 'I', domain: 'ecom', title: 'منتج رابح ولا براند؟', why: 'سؤال المبتدئين', published: new Date(Date.now() - 864e5).toISOString(), verified_by: 'bot', check: { method: 'yt-dlp-url', at: new Date().toISOString() }, verified: true, verified_at: new Date().toISOString() }] };
  const fx = path.join(dir, 'bot.json'); fs.writeFileSync(fx, JSON.stringify(bot));
  const s = startServer(8931, dir, { SOCIAL_BOT_FIXTURE: fx }); await s.ready();
  try {
    const anon = await s.call('/seed.json'); assert.equal(anon.status, 200);
    assert.match(anon.headers.get('cache-control') || '', /no-cache/);
    const o = anon.body; assert.ok(Array.isArray(o.videos) && o.videos.length > 5 && o.videos.length <= 60); assert.ok(Array.isArray(o.news) && o.news.length <= 25);
    assert.ok(o.meta && Array.isArray(o.meta.domains) && o.meta.authed === false && o.meta.via === null && !('counts' in o.meta));
    assert.ok(o.videos.every((x) => x.kind === 'video' && x.platform === 'youtube' && x.myVote === null && x.key && x.cid), 'youtube only, no votes');
    assert.ok(!o.videos.some((x) => ['tiktok', 'instagram', 'facebook'].includes(x.platform) || x.verifiedBy === 'bot'));
    // نفس ما يشوفو الزائر في /api/feed
    const pub = (await s.call('/api/feed?tab=videos')).body; assert.deepStrictEqual(o.videos.map((x) => x.key), pub.slice(0, o.videos.length).map((x) => x.key));
    // المفتاح/الدخول ما يغيّروش اللقطة (عامة دايما) وما يتسربش والو
    const keyed = await s.call('/seed.json', { headers: { 'x-vote-key': KEY } }); assert.deepStrictEqual(keyed.body.videos.map((x) => x.key), o.videos.map((x) => x.key));
    const raw = JSON.stringify(o); assert.ok(!raw.includes(KEY) && !/h-test-pass|SESSION_SECRET|UPSTASH|api[_-]?key/i.test(raw));
    assert.ok(raw.length < 400e3, 'size ' + raw.length);
    // الفيد الخاص بالمفتاح فيه ريل البوت، واللقطة لا
    const priv = (await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': KEY } })).body; assert.ok(priv.some((x) => x.platform === 'tiktok'), 'sanity: key feed has the bot reel');
  } finally { await s.stop(); }
});

// ---- منطق العميل في vm: الطابور واللقطة
function sandbox({ key = '', needKeyV = true, seen = [], now = Date.now() } = {}) {
  const store = new Map(); const sent = []; let behave = () => ({ ok: true, status: 200 });
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const ctx = { localStorage, JSON, Date, Array, Object, Promise, setTimeout, S: { srvUp: false, meta: { domains: [['biz', 'بزنس']], votesNeedKey: needKeyV, authed: false } }, storedKey: () => key, needKey: () => needKeyV && !ctx.S.meta.authed,
    isSeen: (it) => seen.includes(it.key), fetch: async (p, o) => { sent.push({ p, h: o.headers, b: JSON.parse(o.body) }); return behave(sent.length); }, api: async () => { throw new Error('x'); }, window: { addEventListener() {} } };
  ctx.LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
  const a = app.indexOf('// ---------- v37: طابور'), b = app.indexOf('// ---------- الإشارات الضمنية');
  const sig = app.indexOf('function signal('), sigEnd = app.indexOf('// ---------- v35: «شفتو»');
  vm.createContext(ctx);
  vm.runInContext(app.slice(a, b) + app.slice(sig, sigEnd) + '\nthis.t={qLoad,qAdd,qFlush,signal,Q_MAX};', ctx);
  return { ctx, store, sent, t: ctx.t, setBehave: (f) => { behave = f; } };
}
test('signal while the server sleeps is queued on the device, not sent; after it wakes the queue flushes in order', async () => {
  const s = sandbox({ key: 'K' }); const it = { key: 'youtube:abc', kind: 'video' };
  s.t.signal('watch', it, { ms: 5000, seen: true }); s.t.signal('skip', { key: 'youtube:def', kind: 'video' }, { ms: 900 });
  assert.equal(s.sent.length, 0); assert.equal(s.t.qLoad().length, 2);
  s.ctx.S.srvUp = true; await s.t.qFlush();
  assert.deepStrictEqual(s.sent.map((x) => x.b.key), ['youtube:abc', 'youtube:def']); assert.equal(s.sent[0].h['x-vote-key'], 'K');
  assert.equal(s.t.qLoad().length, 0); assert.equal(s.store.has('rilzat:q'), false, 'queue key removed when empty');
});
test('no key and key required: nothing is queued (same as before: signals are dropped without access)', () => {
  const s = sandbox({ key: '' }); s.t.signal('watch', { key: 'youtube:abc', kind: 'video' }, { ms: 5000 });
  assert.equal(s.t.qLoad().length, 0); assert.equal(s.ctx.S.sigDropped, 1);
});
test('queue: server error keeps the rest, 403 keeps them, a 4xx bad request is dropped, caps at 200, expires after 7 days, only allowed paths, latest vote per video wins', async () => {
  const s = sandbox({ key: 'K' });
  s.t.qAdd('/api/feedback', { key: 'v1', vote: 'like' }); s.t.qAdd('/api/feedback', { key: 'v1', vote: 'dislike' }); s.t.qAdd('/api/signal', { key: 'v2', type: 'watch' }); s.t.qAdd('/api/signal', { key: 'v3', type: 'watch' });
  assert.deepStrictEqual(s.t.qLoad().map((x) => x.b.vote || x.b.type), ['dislike', 'watch', 'watch'], 'older vote on same video replaced');
  s.ctx.S.srvUp = true;
  s.setBehave((n) => (n === 2 ? { ok: false, status: 503 } : { ok: true, status: 200 })); await s.t.qFlush();
  assert.equal(s.sent.length, 2); assert.deepStrictEqual(s.t.qLoad().map((x) => x.b.key), ['v2', 'v3'], 'stopped at the 503, kept the rest');
  s.setBehave(() => ({ ok: false, status: 403 })); await s.t.qFlush(); assert.equal(s.t.qLoad().length, 2, '403 keeps the queue');
  s.setBehave((n) => ({ ok: false, status: 400 })); await s.t.qFlush(); assert.equal(s.t.qLoad().length, 0, 'bad request dropped');
  for (let i = 0; i < 230; i++) s.t.qAdd('/api/signal', { key: 'k' + i, type: 'watch' }); assert.equal(JSON.parse(s.store.get('rilzat:q')).length, 200);
  s.store.set('rilzat:q', JSON.stringify([{ p: '/api/signal', b: { key: 'old' }, t: Date.now() - 8 * 864e5 }, { p: '/api/admin', b: { x: 1 }, t: Date.now() }, { p: '/api/signal', b: { key: 'ok' }, t: Date.now() }]));
  assert.deepStrictEqual(s.t.qLoad().map((x) => x.b.key), ['ok']);
});
test('client wiring: api() flips srvUp on the first real success (not /seed.json) and flushes; vote() while asleep is optimistic + queued', () => {
  assert.ok(/r\.ok && p !== '\/seed\.json' && !S\.srvUp\) \{ S\.srvUp = true; setTimeout\(qFlush, 300\); \}/.test(app));
  const v = app.match(/async function vote\(key, v, reason\) \{[\s\S]*?\n\}/)[0];
  assert.ok(/if \(!S\.srvUp\) \{[\s\S]*?qAdd\('\/api\/feedback'[\s\S]*?applyVoteUi\(key[\s\S]*?return send;/.test(v));
  assert.ok(/window\.addEventListener\('online', \(\) => \{ setTimeout\(qFlush/.test(app));
});
function seedSandbox(o, { key = '', seen = [], savedMeta = null } = {}) {
  const store = new Map(); const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  if (savedMeta) store.set('rilzat:meta', JSON.stringify(savedMeta));
  const ctx = { localStorage, JSON, Date, Array, Object, Promise, isSeen: (it) => seen.includes(it.key), storedKey: () => key, api: async (p) => { if (p !== '/seed.json') throw new Error('p'); if (o instanceof Error) throw o; return o; } };
  ctx.LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } } };
  const a = app.indexOf("const META_KEY"), b = app.indexOf('function saveSnap'), c = app.indexOf('async function loadSeed'), d = app.indexOf('function wakeChip');
  vm.createContext(ctx); vm.runInContext(app.slice(a, b) + app.slice(c, d) + '\nthis.loadSeed=loadSeed;', ctx); return ctx;
}
const V = (k) => ({ key: k, kind: 'video', platform: 'youtube', id: k.slice(8), title: 't' + k });
const seedO = (extra = {}) => ({ v: 1, at: new Date().toISOString(), meta: { domains: [['biz', 'بزنس']], votesNeedKey: true, login: true, authed: false }, videos: [V('youtube:aaaaaaaa'), V('youtube:bbbbbbbb'), V('youtube:cccccccc')], news: [{ key: 'news:x', kind: 'news' }], ...extra });
test('loadSeed: skips seen videos, ignores an old / broken / empty seed, merges the last known auth state', async () => {
  const ok = await seedSandbox(seedO(), { seen: ['youtube:aaaaaaaa'] }).loadSeed(); assert.deepStrictEqual(ok.videos.map((x) => x.key), ['youtube:bbbbbbbb', 'youtube:cccccccc']); assert.equal(ok.news.length, 1); assert.equal(ok.seed, true);
  assert.equal(await seedSandbox(seedO({ at: new Date(Date.now() - 31 * 864e5).toISOString() })).loadSeed(), null, '31 days old');
  assert.equal(await seedSandbox(seedO(), { seen: ['youtube:aaaaaaaa', 'youtube:bbbbbbbb', 'youtube:cccccccc'] }).loadSeed(), null, 'all seen → fall through to the server');
  for (const bad of [null, {}, { at: new Date().toISOString(), meta: {}, videos: [] }, seedO({ videos: [] }), seedO({ meta: { domains: 'x' } }), seedO({ videos: [{ key: 'z', kind: 'news' }] })]) assert.equal(await seedSandbox(bad).loadSeed(), null);
  assert.equal(await seedSandbox(new Error('timeout')).loadSeed(), null, 'no cached seed and server asleep → null after the 2.5 s cap');
  const m = await seedSandbox(seedO(), { key: 'K', savedMeta: { mode: 'key', meta: { domains: [['biz', 'بزنس'], ['u_1', 'خاص']], votesNeedKey: true, authed: true } } }).loadSeed(); assert.equal(m.meta.authed, true); assert.equal(m.meta.domains.length, 2);
  const n = await seedSandbox(seedO(), { key: '', savedMeta: { mode: 'key', meta: { domains: [['u_1', 'خاص']], authed: true } } }).loadSeed(); assert.equal(n.meta.authed, false, 'key removed from the device → the saved key-mode meta is not used'); assert.equal(n.meta.domains.length, 1 && n.meta.domains.length);
});
test('saveSnap remembers the auth state separately, even when every video was seen (meta survives an empty snapshot)', () => {
  assert.ok(/localStorage\.setItem\(META_KEY, JSON\.stringify\(\{ mode: snapMode\(\), meta: S\.meta \}\)\)/.test(app));
  const sv = app.match(/function saveSnap\(\) \{[\s\S]*?\n\}/)[0]; assert.ok(sv.indexOf('META_KEY') < sv.indexOf('S.items.videos.length'));
});
test('after the server wakes, the queue is flushed BEFORE the fresh feed is fetched (a vote made while asleep is not undone by the merge)', () => {
  const r = app.match(/async function refreshAfterSnap\(metaP\) \{[\s\S]*?\n\}/)[0];
  assert.ok(r.indexOf('await qFlush()') > 0 && r.indexOf('await qFlush()') < r.indexOf('await loadFeeds('));
});
test('version v37 everywhere', () => {
  assert.ok(app.includes("const APP_V = 'v37'") && app.includes('ريلزات v37') && /const V = 'rilzat-v37'/.test(sw));
  for (const f of ['app.css', 'app.js', 'waste.js']) assert.ok(html.includes(`/${f}?v=37`) && sw.includes(`/${f}?v=37`), f);
});

test('issue #47: a vote changed while the queued vote is in flight is not deleted by the flush (removed by entry id, not slice(1))', async () => {
  const s = sandbox({ key: 'K' }); let release; const gate = new Promise((r) => { release = r; });
  const orig = s.ctx.fetch; s.ctx.fetch = async (p, o) => { const r = await orig(p, o); await gate; return r; };
  s.t.qAdd('/api/feedback', { key: 'v1', vote: 'like' }); s.ctx.S.srvUp = true;
  const f = s.t.qFlush(); await new Promise((r) => setTimeout(r, 20));
  s.t.qAdd('/api/feedback', { key: 'v1', vote: 'dislike' });
  release(); await f;
  assert.deepStrictEqual(s.sent.map((x) => x.b.vote), ['like', 'dislike'], 'the newer vote is sent too, in the same flush'); assert.equal(s.t.qLoad().length, 0);
});
test('issue #47: queued entries saved by v37 (no id) are still removed after being sent (no infinite loop)', async () => {
  const s = sandbox({ key: 'K' }); s.store.set('rilzat:q', JSON.stringify([{ p: '/api/signal', b: { key: 'a', type: 'watch' }, t: Date.now() }, { p: '/api/signal', b: { key: 'b', type: 'watch' }, t: Date.now() }]));
  s.ctx.S.srvUp = true; await s.t.qFlush(); assert.equal(s.sent.length, 2); assert.equal(s.t.qLoad().length, 0);
});
