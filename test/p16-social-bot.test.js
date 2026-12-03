'use strict';
// REQUEST-SOCIAL-BOT-01: فيديوهات TikTok/IG/FB اختارها البوت وتحقق منها (فرع social-feed). المالك برك، تحقق صارم، بلا قياس إكمال
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const SO = require('../lib/social');
const { startServer, tmp, KEY } = require('./harness');

const NOW = Date.parse('2026-12-03T12:00:00Z');
const good = (o = {}) => ({ platform: 'tiktok', id: '7711441873189031189', url: 'https://www.tiktok.com/@ilyesderradji/video/7711441873189031189', account: '@ilyesderradji', author: 'Ilyes Derradji',
  domain: 'ecom', title: 'منتج ولا براند؟ أسئلة المبتدئين', why: 'تسمع أسئلة المبتدئين', published: '2026-11-23T18:52:54Z', verified_by: 'bot', check: { method: 'yt-dlp-account-listing', at: '2026-12-03T11:51:14Z' }, ...o });
const dom = (c) => ['ecom', 'cam'].includes(c); const rules = (t) => (/ربح مضمون|ربا/.test(t) ? 'rules' : null);

test('botItems: accepts a verified item, canonical URL, sanitised, metrics none, marked bot', () => {
  const r = SO.botItems({ items: [good({ title: '<b>عنوان</b>\u0000' })] }, dom, rules, NOW);
  assert.strictEqual(r.items.length, 1); assert.strictEqual(r.rejected, 0);
  const it = r.items[0];
  assert.strictEqual(it.key, 'tiktok:https://www.tiktok.com/@ilyesderradji/video/7711441873189031189');
  assert.strictEqual(it.metrics, 'none'); assert.strictEqual(it.verifiedBy, 'bot'); assert.strictEqual(it.checkMethod, 'yt-dlp-account-listing');
  assert.ok(!/[<>\u0000]/.test(it.title)); assert.strictEqual(it.account, '@ilyesderradji');
});

test('botItems: rejects anything not verified or not matching (never trust the file)', () => {
  const bad = [
    good({ verified_by: undefined }), good({ verified_by: 'owner' }), good({ platform: 'myspace' }),
    good({ url: 'https://evil.com/@ilyesderradji/video/7711441873189031189' }), good({ url: 'https://vm.tiktok.com/ZM1/' }),
    good({ url: 'http://www.tiktok.com/@ilyesderradji/video/7711441873189031189' }),
    good({ id: '7711441873189031180' }), good({ account: '@someoneelse' }),
    good({ check: undefined }), good({ check: { method: 'trust-me', at: '2026-12-03T11:00:00Z' } }), good({ check: { method: 'oembed', at: '2027-06-01T00:00:00Z' } }),
    good({ published: '2027-01-01T00:00:00Z' }), good({ published: 'yesterday' }), good({ domain: 'zzz' }),
    good({ title: '' }), good({ title: 'ربح مضمون 100%' }), good({ why: 'قرض بالربا' }), null, 'x',
  ];
  const r = SO.botItems({ items: bad }, dom, rules, NOW);
  assert.strictEqual(r.items.length, 0); assert.strictEqual(r.rejected, bad.length);
  const dup = SO.botItems({ items: [good(), good({ url: 'https://m.tiktok.com/@ilyesderradji/video/7711441873189031189' })] }, dom, rules, NOW);
  assert.strictEqual(dup.items.length, 1, 'same video twice counted once');
  assert.strictEqual(SO.botItems({ items: Array.from({ length: SO.BOT_MAX + 50 }, () => good()) }, dom, rules, NOW).rejected, SO.BOT_MAX - 1, 'capped at BOT_MAX');
  assert.deepStrictEqual(SO.botItems(null, dom, rules, NOW).items, []);
});

test('API: bot items reach password session AND vote-key (?k=) but never anonymous visitors; admin endpoints stay password-only; votes work, invalid items dropped', async () => {
  const dir = tmp('rilzat-p16-'); fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [], news: [], errors: [] }));
  const fx = path.join(dir, 'bot.json');
  fs.writeFileSync(fx, JSON.stringify({ items: [
    good({ published: new Date(Date.now() - 864e5).toISOString().replace(/\.\d+Z$/, 'Z'), check: { method: 'yt-dlp-account-listing', at: new Date(Date.now() - 6e4).toISOString() } }),
    good({ id: '7709854987102211380', url: 'https://www.tiktok.com/@hikvision.gulf/video/7709854987102211380', account: '@hikvision.gulf', author: 'Hikvision.Gulf', domain: 'cam', title: 'HIK بالعربي: DarkFighter', published: '2026-11-19', check: { method: 'yt-dlp-account-listing', at: new Date(Date.now() - 6e4).toISOString() } }),
    good({ id: '7700000000000000001', url: 'https://evil.example/@x/video/7700000000000000001', account: '@x' }),
    good({ id: '7700000000000000002', url: 'https://www.tiktok.com/@x/video/7700000000000000002', account: '@x', title: 'ربح مضمون 100% في أسبوع' }),
  ] }));
  const s = startServer(8836, dir, { SOCIAL_BOT_FIXTURE: fx });
  try {
    await s.ready(); const sess = await s.login();
    const own = (await s.call('/api/feed?tab=videos', { headers: sess })).body;
    assert.deepStrictEqual(own.map((x) => x.platform + ':' + x.account).sort(), ['tiktok:@hikvision.gulf', 'tiktok:@ilyesderradji']);
    assert.ok(own.every((x) => x.verifiedBy === 'bot' && x.metrics === 'none' && x.why));
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos')).body, [], 'never public');
    const vk = (await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': KEY } })).body;
    assert.deepStrictEqual(vk.map((x) => x.key).sort(), own.map((x) => x.key).sort(), 'vote-key (private link) sees the same bot items as the password session');
    assert.ok(vk.every((x) => x.verifiedBy === 'bot' && x.metrics === 'none' && x.why && x.platform === 'tiktok'), 'badge/why fields present for vote-key');
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos&domain=cam', { headers: { 'x-vote-key': KEY } })).body.length, 1, 'domain filter applies for vote-key');
    assert.strictEqual((await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': 'wrong-key' } })).body.length, 0, 'wrong key = anonymous = nothing');
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': KEY } })).body.filter((x) => x.myVote).length, 0);
    // vote-key can vote and signal on a bot item (persisted); admin endpoints still refuse the key
    const vr = await s.post({ 'x-vote-key': KEY }, '/api/feedback', { vote: 'like', key: vk[0].key }); assert.strictEqual(vr.status, 200); assert.strictEqual(vr.body.persisted, true);
    assert.strictEqual(vr.body.votes, 1, 'stored as a full record, not partial');
    const sg = await s.post({ 'x-vote-key': KEY }, '/api/signal', { key: vk[0].key, type: 'save' }); assert.strictEqual(sg.status, 200); assert.strictEqual(sg.body.ok, true, 'signal accepted for bot item via vote-key');
    for (const [m, p2, b] of [['GET', '/api/social'], ['POST', '/api/social', { action: 'add', url: 'https://www.tiktok.com/@x/video/7700000000000000009', domain: 'cam' }], ['GET', '/api/report'], ['GET', '/api/insights'], ['GET', '/api/prefs'], ['POST', '/api/domains', { action: 'archive', code: 'cam' }]]) {
      const r2 = m === 'GET' ? await s.call(p2, { headers: { 'x-vote-key': KEY } }) : await s.post({ 'x-vote-key': KEY }, p2, b);
      assert.ok([401, 403].includes(r2.status), `${m} ${p2} must refuse the vote key (got ${r2.status})`);
    }
    // owner-archived domain: bot items in it vanish for vote-key too (owner settings respected)
    assert.strictEqual((await s.post(sess, '/api/domains', { action: 'archive', code: 'cam' })).status, 200);
    assert.strictEqual((await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': KEY } })).body.filter((x) => x.domain === 'cam').length, 0, 'archived domain hidden for vote-key');
    assert.strictEqual((await s.post(sess, '/api/domains', { action: 'restore', code: 'cam' })).status, 200);
    const r = await s.post(sess, '/api/feedback', { vote: 'like', key: own[0].key }); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.persisted, true);
    const so = (await s.call('/api/social', { headers: sess })).body; assert.strictEqual(so.bot.count, 2); assert.ok(so.bot.feedAt);
    assert.strictEqual((await s.call('/api/feed?tab=videos&domain=cam', { headers: sess })).body.length, 1, 'domain filter applies');
    assert.ok(!s.logs.join('').includes('evil.example'), 'rejected URLs not logged');
  } finally { await s.stop(); }
});

test('server + UI: fixed feed host, no redirects, size cap; card shows bot badge and no completion metric', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(src, /const BOT_FEED_URL = 'https:\/\/raw\.githubusercontent\.com\/mskarim20-prog\/rilzat\/social-feed\/social-bot\.json';/);
  const fn = src.slice(src.indexOf('async function refreshBotFeed'), src.indexOf('async function refreshBotFeed') + 1200);
  assert.ok(fn.includes("redirect: 'manual'") && fn.includes('262144') && fn.includes('fetch(BOT_FEED_URL'), 'fixed URL, manual redirects, size cap');
  assert.ok(!/process\.env\.[A-Z_]*FEED_URL/.test(src), 'feed URL not configurable from env');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  assert.ok(app.includes("it.verifiedBy === 'bot' ? ' · 🤖 اختارها البوت'") && app.includes('بلا قياس إكمال') && app.includes('فيديوهات اختارها البوت'));
});
