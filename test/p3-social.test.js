'use strict';
// REQUEST-SOCIAL-MULTIPLATFORM-01 دفعة 1: روابط عامة يضيفها المالك، تحقق TikTok oEmbed، Instagram/Facebook «غير متحقق» وما يظهروش
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const SO = require('../lib/social');
const { startServer, tmp, KEY } = require('./harness');

test('parse: only full public video URLs on the three hosts; canonical rebuild; rejects SSRF/XSS/shorteners', () => {
  const ok = {
    'https://www.tiktok.com/@user.name/video/7300000000000000001?lang=en&x=<y>': 'https://www.tiktok.com/@user.name/video/7300000000000000001',
    'https://m.tiktok.com/@ab_c/video/123456789': 'https://www.tiktok.com/@ab_c/video/123456789',
    'https://instagram.com/reels/Cabc123': 'https://www.instagram.com/reel/Cabc123/',
    'https://www.instagram.com/p/Cabc123/': 'https://www.instagram.com/p/Cabc123/',
    'https://www.facebook.com/page.name/videos/1234567890/': 'https://www.facebook.com/page.name/videos/1234567890/',
    'https://www.facebook.com/watch/?v=1234567890&foo=bar': 'https://www.facebook.com/watch/?v=1234567890',
    'https://web.facebook.com/reel/1234567': 'https://www.facebook.com/reel/1234567',
  };
  for (const [u, c] of Object.entries(ok)) { if (u.includes('<')) { assert.strictEqual(SO.parse(u), null, 'raw < rejected'); continue; } assert.strictEqual(SO.parse(u).url, c, u); }
  for (const u of ['http://www.tiktok.com/@ab/video/123456789', 'https://vm.tiktok.com/ZM123/', 'https://fb.watch/abc/', 'https://evil.com/@ab/video/123456789',
    'https://www.tiktok.com.evil.com/@ab/video/123456789', 'https://user:pw@www.tiktok.com/@ab/video/123456789', 'https://www.tiktok.com:8443/@ab/video/123456789',
    'https://127.0.0.1/@ab/video/123456789', 'javascript:alert(1)', 'https://www.tiktok.com/@ab/video/123456789"><script>', 'https://www.instagram.com/stories/x/1/',
    'https://www.facebook.com/profile.php?id=1', '', null, 42, 'x'.repeat(600)]) assert.strictEqual(SO.parse(u), null, String(u));
});

test('verify: TikTok needs full oEmbed metadata; minimal/foreign/mismatch never verified; IG/FB unverified without network', async () => {
  const p = SO.parse('https://www.tiktok.com/@realacc/video/7300000000000000001');
  const fx = (r) => async () => r;
  assert.strictEqual((await SO.verify(p, fx({ status: 200, json: { provider_name: 'TikTok', title: 'شرح تركيب كاميرا', author_name: 'Real', author_url: 'https://www.tiktok.com/@realacc', embed_product_id: '7300000000000000001' } }))).status, 'verified');
  assert.strictEqual((await SO.verify(p, fx({ status: 200, json: { provider_name: 'TikTok', embed_product_id: '7300000000000000001' } }))).status, 'unverified', 'minimal 200 response (TikTok answers 200 even for missing videos)');
  assert.strictEqual((await SO.verify(p, fx({ status: 200, json: { provider_name: 'TikTok', title: 't', author_name: 'x', embed_product_id: '999' } }))).status, 'mismatch');
  assert.strictEqual((await SO.verify(p, fx({ status: 200, json: { provider_name: 'TikTok', title: 't', author_name: 'x', author_url: 'https://www.tiktok.com/@other' } }))).status, 'mismatch');
  assert.strictEqual((await SO.verify(p, fx({ status: 404, json: null }))).status, 'unavailable');
  assert.strictEqual((await SO.verify(p, fx({ status: 500, json: null }))).status, 'error');
  assert.strictEqual((await SO.verify(p, async () => { throw new Error('net'); })).status, 'error');
  const v = await SO.verify(p, fx({ status: 200, json: { provider_name: 'TikTok', title: '<img src=x onerror=alert(1)>title', author_name: 'A\u0000B', author_url: 'https://www.tiktok.com/@realacc', embed_product_id: '7300000000000000001' } }));
  assert.ok(!/[<>\u0000]/.test(v.meta.title + v.meta.author), 'metadata sanitised');
  let called = false; const ig = await SO.verify(SO.parse('https://www.instagram.com/reel/Cabc123/'), async () => { called = true; });
  assert.strictEqual(ig.status, 'unverified'); assert.strictEqual(called, false, 'no network for IG/FB');
});

test('feedItems shows verified only; add/edit/remove dedupe by platform id and apply rules', () => {
  const st = SO.normalize({}); const dom = (c) => ['cam', 'biz'].includes(c); const rules = (t) => (/ربا/.test(t) ? 'rules' : null);
  const a = SO.parse('https://www.tiktok.com/@realacc/video/7300000000000000001');
  assert.ok(SO.add(st, a, { domain: 'cam', title: 'x' }, dom, rules).ok);
  assert.strictEqual(SO.add(st, SO.parse('https://m.tiktok.com/@realacc/video/7300000000000000001'), { domain: 'cam' }, dom, rules).status, 409, 'same video other URL form');
  assert.strictEqual(SO.add(st, SO.parse('https://www.instagram.com/reel/Cabc123/'), { domain: 'nope' }, dom, rules).error, 'domain');
  assert.strictEqual(SO.add(st, SO.parse('https://www.instagram.com/reel/Cabc123/'), { domain: 'biz', note: 'قرض بالربا' }, dom, rules).error, 'rules');
  assert.ok(SO.add(st, SO.parse('https://www.instagram.com/reel/Cabc123/'), { domain: 'biz' }, dom, rules).ok);
  assert.strictEqual(SO.feedItems(st).length, 0, 'pending items hidden');
  SO.applyCheck(st, 'tiktok:7300000000000000001', { status: 'verified', checkedAt: 'now', meta: { title: 'T', author: 'A', account: '@realacc' } });
  SO.applyCheck(st, 'instagram:Cabc123', { status: 'unverified', checkedAt: 'now' });
  const f = SO.feedItems(st); assert.strictEqual(f.length, 1); assert.strictEqual(f[0].platform, 'tiktok'); assert.strictEqual(f[0].metrics, 'none');
  assert.ok(SO.edit(st, 'tiktok:7300000000000000001', { domain: 'biz', title: 'جديد' }, dom, rules).ok);
  assert.strictEqual(SO.edit(st, 'tiktok:7300000000000000001', { note: 'ربا' }, dom, rules).error, 'rules');
  assert.strictEqual(SO.remove(st, 'nope:1').status, 404);
  assert.ok(SO.remove(st, 'instagram:Cabc123').ok); assert.strictEqual(st.items.length, 1);
});

test('API /api/social: owner-only, verified TikTok enters owner feed only, IG unverified hidden, persistence, votes, platform filter', async () => {
  const dir = tmp('rilzat-p3-');
  const T1 = 'https://www.tiktok.com/@realacc/video/7300000000000000001'; const T2 = 'https://www.tiktok.com/@ghost/video/7300000000000000002';
  const fxFile = path.join(dir, 'fx.json');
  fs.writeFileSync(fxFile, JSON.stringify({
    ['https://www.tiktok.com/oembed?url=' + encodeURIComponent(T1)]: { status: 200, json: { provider_name: 'TikTok', title: 'طريقة تركيب كاميرا مراقبة', author_name: 'Real Acc', author_url: 'https://www.tiktok.com/@realacc', embed_product_id: '7300000000000000001' } },
    ['https://www.tiktok.com/oembed?url=' + encodeURIComponent(T2)]: { status: 200, json: { provider_name: 'TikTok', embed_product_id: '7300000000000000002' } },
  }));
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [], news: [], errors: [] }));
  let s = startServer(8831, dir, { SOCIAL_FIXTURE: fxFile });
  try {
    await s.ready(); const sess = await s.login(); const keyH = { 'x-vote-key': KEY };
    for (const h of [{}, keyH]) { assert.strictEqual((await s.call('/api/social', { headers: h })).status, 403); assert.strictEqual((await s.post(h, '/api/social', { action: 'add', url: T1, domain: 'cam' })).status, 403); }
    assert.strictEqual((await s.call('/api/social', { method: 'POST', headers: { ...sess, origin: 'https://evil.example' }, body: JSON.stringify({ action: 'add', url: T1, domain: 'cam' }) })).status, 403, 'foreign origin');
    assert.strictEqual((await s.post(sess, '/api/social', { action: 'add', url: 'https://169.254.169.254/latest/meta-data', domain: 'cam' })).status, 400);
    assert.strictEqual((await s.post(sess, '/api/social', { action: 'add', url: 'https://vm.tiktok.com/ZM1/', domain: 'cam' })).status, 400);
    let r = await s.post(sess, '/api/social', { action: 'add', url: T1 + '?is_from_webapp=1', domain: 'cam', note: 'تركيب عملي' });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.item.status, 'verified'); assert.strictEqual(r.body.item.url, T1);
    assert.strictEqual((await s.post(sess, '/api/social', { action: 'add', url: T1, domain: 'cam' })).status, 409);
    r = await s.post(sess, '/api/social', { action: 'add', url: T2, domain: 'cam' }); assert.strictEqual(r.body.item.status, 'unverified');
    r = await s.post(sess, '/api/social', { action: 'add', url: 'https://www.instagram.com/reel/Cabc123/', domain: 'biz' }); assert.strictEqual(r.body.item.status, 'unverified');
    assert.strictEqual((await s.post(sess, '/api/social', { action: 'add', url: 'https://www.facebook.com/reel/1234567', domain: 'biz', note: 'ربح مضمون 100%' })).status, 400, 'content rules on note');
    const own = (await s.call('/api/feed?tab=videos', { headers: sess })).body;
    assert.deepStrictEqual(own.map((x) => x.key), ['tiktok:' + T1], 'only the verified link reaches the owner feed');
    assert.strictEqual(own[0].metrics, 'none');
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos')).body, [], 'never in the public feed');
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos', { headers: keyH })).body, [], 'never for VOTE_KEY');
    // vote on it works (owner)
    r = await s.post(sess, '/api/feedback', { vote: 'like', key: 'tiktok:' + T1 }); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.persisted, true);
    // platform filter
    assert.strictEqual((await s.post(sess, '/api/prefs', { platformsOff: ['myspace'] })).status, 400);
    assert.strictEqual((await s.post(sess, '/api/prefs', { platformsOff: ['tiktok'] })).status, 200);
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos', { headers: sess })).body, []);
    assert.strictEqual((await s.post(sess, '/api/prefs', { platformsOff: [] })).status, 200);
    // restart: persisted
    await s.stop(); s = startServer(8831, dir, { SOCIAL_FIXTURE: fxFile }); await s.ready(); const sess2 = await s.login();
    const list = (await s.call('/api/social', { headers: sess2 })).body;
    assert.strictEqual(list.items.length, 3); assert.deepStrictEqual(list.verifiable, ['tiktok']);
    assert.strictEqual((await s.call('/api/feed?tab=videos', { headers: sess2 })).body.length, 1);
    // edit, recheck, delete
    assert.strictEqual((await s.post(sess2, '/api/social', { action: 'edit', key: 'tiktok:7300000000000000001', domain: 'zzz' })).status, 400);
    assert.strictEqual((await s.post(sess2, '/api/social', { action: 'edit', key: 'tiktok:7300000000000000001', domain: 'biz' })).status, 200);
    assert.strictEqual((await s.post(sess2, '/api/social', { action: 'recheck', key: 'tiktok:7300000000000000002' })).body.item.status, 'unverified');
    assert.strictEqual((await s.post(sess2, '/api/social', { action: 'delete', key: 'tiktok:7300000000000000001' })).status, 200);
    assert.strictEqual((await s.post(sess2, '/api/social', { action: 'delete', key: 'tiktok:7300000000000000001' })).status, 404);
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos', { headers: sess2 })).body, []);
    assert.ok(!fs.readdirSync(path.join(__dirname, '..', 'data')).some((f) => /usocial/.test(f)), 'nothing written into the repo data dir');
  } finally { await s.stop(); }
});

test('UI: social sheet escapes values, explains limits, links open with noopener', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  for (const t of ["case 'social'", "case 'so-add'", "data-act=\"so-chk\"", 'rel="noopener noreferrer"', 'ما يظهروش في الفيد', 'ما نقيسوش الإكمال', "data-act=\"plat\""]) assert.ok(app.includes(t), t);
  assert.ok(app.includes('${esc(x.url)}') && app.includes('${esc(x.key)}'));
});

test('review #10: clear rejection reasons (short links explained), stricter TikTok verification', async () => {
  assert.strictEqual(SO.rejectReason('https://vm.tiktok.com/ZM1/'), 'short');
  assert.strictEqual(SO.rejectReason('https://fb.watch/abc/'), 'short');
  assert.strictEqual(SO.rejectReason('http://www.tiktok.com/@ab/video/123456789'), 'scheme');
  assert.strictEqual(SO.rejectReason('https://evil.com/@ab/video/1'), 'host');
  assert.strictEqual(SO.rejectReason('https://www.tiktok.com/@ab'), 'format');
  for (const k of ['short', 'host', 'scheme', 'format']) assert.ok(SO.REJECT_MSG[k]);
  const p = SO.parse('https://www.tiktok.com/@realacc/video/7300000000000000001');
  const noAuthorUrl = await SO.verify(p, async () => ({ status: 200, json: { provider_name: 'TikTok', title: 't', author_name: 'x', embed_product_id: '7300000000000000001' } }));
  assert.strictEqual(noAuthorUrl.status, 'unverified', 'title + name but no author_url is not enough');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  assert.ok(app.includes('e.body = await r.json()') && app.includes("e.body.message") && app.includes('id="so-err"'), 'server messages reach the user');
  // API returns reason + message
  const dir = tmp('rilzat-p3b-'); fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [], news: [] }));
  const s = startServer(8833, dir);
  try {
    await s.ready(); const sess = await s.login();
    const r = await s.post(sess, '/api/social', { action: 'add', url: 'https://vm.tiktok.com/ZM1/', domain: 'cam' });
    assert.strictEqual(r.status, 400); assert.strictEqual(r.body.reason, 'short'); assert.match(r.body.message, /مختصر/);
    assert.ok(!s.logs.join('').includes('vm.tiktok.com/ZM1'), 'the URL itself is not logged');
  } finally { await s.stop(); }
});
