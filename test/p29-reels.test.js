'use strict';
// v36: «ماكش حاط ريلزات الفايس والتيك والانستا» — كل ثالث بطاقة ريلز (TikTok/IG/FB) من social-feed، والأحدث أولا داخل كل نوع
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const FR = require('../lib/fresh');
const { startServer, tmp, KEY, chansOf } = require('./harness');
const yt = (id, h = 0) => ({ platform: 'youtube', id, published: new Date(Date.now() - h * 3600e3).toISOString() });
const tk = (id) => ({ platform: 'tiktok', id, url: 'https://www.tiktok.com/@a/video/' + id });

test('interleaveReels: every 3rd card is a reel while reels last; order inside each type is kept; stable when a type is missing', () => {
  const list = [...Array.from({ length: 12 }, (_, i) => yt('y' + i)), ...Array.from({ length: 4 }, (_, i) => tk('70000000000000000' + i))];
  const o = FR.interleaveReels(list);
  assert.deepStrictEqual(o.map((x) => x.platform === 'tiktok' ? 'T' : 'Y'), ['Y', 'Y', 'T', 'Y', 'Y', 'T', 'Y', 'Y', 'T', 'Y', 'Y', 'T', 'Y', 'Y', 'Y', 'Y']);
  assert.deepStrictEqual(o.filter((x) => x.platform === 'youtube').map((x) => x.id), list.filter((x) => x.platform === 'youtube').map((x) => x.id));
  assert.deepStrictEqual(o.filter((x) => x.platform === 'tiktok').map((x) => x.id), list.filter((x) => x.platform === 'tiktok').map((x) => x.id));
  const few = [yt('a'), tk('700000000000000001'), yt('b'), yt('c')];
  assert.deepStrictEqual(FR.interleaveReels(few).map((x) => x.id), ['a', 'b', '700000000000000001', 'c']);
  const onlyReels = [tk('700000000000000001'), tk('700000000000000002')];
  assert.deepStrictEqual(FR.interleaveReels(onlyReels), onlyReels);
  assert.deepStrictEqual(FR.interleaveReels([]), []);
  const many = [...Array.from({ length: 2 }, (_, i) => yt('y' + i)), ...Array.from({ length: 5 }, (_, i) => tk('70000000000000000' + i))];
  assert.deepStrictEqual(FR.interleaveReels(many).map((x) => x.platform === 'tiktok' ? 'T' : 'Y'), ['Y', 'Y', 'T', 'T', 'T', 'T', 'T'], 'extra reels go to the end, none dropped');
  assert.ok(FR.isReel({ platform: 'instagram' }) && FR.isReel({ platform: 'facebook' }) && !FR.isReel({ platform: 'youtube' }));
});

test('server: /api/feed interleaves verified bot TikTok (1 in 3) for the private key, keeps newest-first inside each type, and never for anonymous; seen reels stay hidden', async () => {
  const dir = tmp('rilzat-p29-'); const cam = chansOf('cam');
  const H6 = 3600e3, now = Date.now(); const at = (h) => new Date(now - h * H6).toISOString();
  const vids = Array.from({ length: 12 }, (_, i) => ({ platform: 'youtube', id: 'ytvid00000' + String(i).padStart(2, '0'), title: 'CCTV guide step by step ' + i, channel: 'c', channelId: cam[0], domain: 'cam', published: at(i * 3), duration: 600, short: false, stats: {} }));
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: vids, news: [] }));
  const bot = Array.from({ length: 4 }, (_, i) => ({ platform: 'tiktok', id: '77114418731890311' + (10 + i), url: 'https://www.tiktok.com/@ilyesderradji/video/77114418731890311' + (10 + i), account: '@ilyesderradji', author: 'x', domain: 'cam', title: 'نصيحة تجارة ' + i, why: 'تجربة', published: at(200 + i * 24).replace(/\.\d+Z$/, 'Z'), verified_by: 'bot', check: { method: 'yt-dlp-account-listing', at: new Date().toISOString() } }));
  const fx = path.join(dir, 'bot.json'); fs.writeFileSync(fx, JSON.stringify({ items: bot }));
  const s = startServer(8869, dir, { SOCIAL_BOT_FIXTURE: fx }); const H = { 'x-vote-key': KEY };
  try {
    await s.ready();
    const f = (await s.call('/api/feed?tab=videos', { headers: H })).body;
    assert.strictEqual(f.filter((x) => x.platform === 'tiktok').length, 4, 'all 4 bot reels present');
    assert.deepStrictEqual(f.slice(0, 12).map((x) => x.platform === 'tiktok' ? 'T' : 'Y'), ['Y', 'Y', 'T', 'Y', 'Y', 'T', 'Y', 'Y', 'T', 'Y', 'Y', 'T']);
    const tp = f.filter((x) => x.platform === 'tiktok').map((x) => Date.parse(x.published)); assert.ok(tp.every((t, i) => i === 0 || tp[i - 1] >= t), 'reels newest first');
    const yp = f.filter((x) => x.platform === 'youtube').map((x) => Date.parse(x.published)); assert.ok(yp.every((t, i) => i === 0 || yp[i - 1] >= t), 'youtube newest first');
    assert.strictEqual((await s.call('/api/feed?tab=videos')).body.filter((x) => x.platform === 'tiktok').length, 0, 'anonymous visitors never get bot reels');
    // a seen reel is not put back by the interleave
    const reel = f.find((x) => x.platform === 'tiktok');
    await s.post(H, '/api/signal', { key: reel.key, type: 'watch', ms: 4000, seen: true });
    const g = (await s.call('/api/feed?tab=videos', { headers: H })).body;
    assert.ok(!g.some((x) => x.key === reel.key)); assert.strictEqual(g.filter((x) => x.platform === 'tiktok').length, 3);
  } finally { await s.stop(); }
});
