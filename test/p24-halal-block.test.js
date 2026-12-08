'use strict';
// v31.1: قاعدة الحلال: قائمة حجب فيديوهات + فيديوهات وصفها فيه رابط وسيط CFD/فوركس. بلا شبكة (الوصف موجود في البيانات).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const R = require('../lib/rules');
const { startServer, tmp, chansOf, vid, KEY } = require('./harness');

test('blocklist holds r61Ud52GFVI with a written reason', () => {
  assert.ok(R.BLOCKED_VIDEO_IDS.r61Ud52GFVI && /XTB/.test(R.BLOCKED_VIDEO_IDS.r61Ud52GFVI));
  assert.deepStrictEqual(R.halalBlock({ platform: 'youtube', id: 'r61Ud52GFVI', description: '' }), { hide: 'blocklist', hit: 'r61Ud52GFVI' });
});

test('brokerLink: matches broker links by host (any TLD / subdomain), ignores plain mentions and unrelated links', () => {
  for (const [d, hit] of [
    ['رابط التسجيل XTB :\nhttps://link-pso.xtb.com/pso/8ON0r', 'xtb'], ['https://www.etoro.com/ref', 'etoro'], ['x https://one.exness.com/a/b', 'exness'],
    ['https://xm.com/promo', 'xm.com'], ['https://www.icmarkets.com/?camp=1', 'icmarkets'], ['https://www.plus500.com/en/', 'plus500'],
    ['https://accounts.binance.com/register?ref=1', 'binance'], ['https://www.bybit.com/invite', 'bybit'],
  ]) assert.strictEqual(R.brokerLink(d), hit, d);
  for (const d of ['XTB broker review (no link)', 'https://www.youtube.com/watch?v=abc https://t.me/channel', 'https://academy.example.com/xtb-review', 'https://example.com/binance-guide', '', null, undefined, 'https://']) assert.strictEqual(R.brokerLink(d), null, String(d));
});

test('halalBlock: only description links hide an item; title mentions alone do not; news is never checked here', () => {
  assert.strictEqual(R.halalBlock({ platform: 'youtube', id: 'zzzzzzzzzz1', title: 'XTB review', description: 'تحليل بلا روابط' }), null);
  assert.deepStrictEqual(R.halalBlock({ platform: 'youtube', id: 'zzzzzzzzzz2', description: 'سجل https://www.etoro.com/x' }), { hide: 'broker_link', hit: 'etoro' });
  assert.strictEqual(R.halalBlock(null), null);
});

test('API: /api/feed drops the blocklisted id and broker-link descriptions, keeps clean videos (anon and key)', async () => {
  const dir = tmp('rz-hb-'); const ch = chansOf('fin')[0]; const now = new Date().toISOString();
  const videos = [vid('r61Ud52GFVI', ch, 'fin', { title: 'مستثمر يشرح عادات مالية' }), vid('bbbbbbbbbb2', ch, 'fin', { title: 'فيديو نظيف عن الادخار', description: 'شرح بسيط https://www.youtube.com/watch?v=1' }),
    vid('bbbbbbbbbb3', ch, 'fin', { title: 'مراجعة منصة تداول تحليل', description: 'سجل من هنا https://link-pso.xtb.com/pso/abc' }), vid('bbbbbbbbbb4', ch, 'fin', { title: 'فيديو آخر عن الميزانية الشهرية', description: 'ref https://one.exness.com/a/x' })];
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos, news: [], videosAt: now, newsAt: now, errors: [] }));
  const s = startServer(8897, dir); await s.ready();
  try {
    for (const h of [{}, { 'x-vote-key': KEY }]) {
      const r = await s.call('/api/feed?tab=videos', { headers: h }); assert.strictEqual(r.status, 200);
      const ids = r.body.map((x) => x.id);
      assert.deepStrictEqual(ids.sort(), ['bbbbbbbbbb2']);
    }
  } finally { await s.stop(); }
});

test('cache refresh path uses the same rules (applyContentRules hooks halalBlock for non-news only)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.ok(src.includes("if (kind !== 'news') { const hb = rules.halalBlock(it);"));
});
