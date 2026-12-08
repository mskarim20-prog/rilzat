'use strict';
// v36: «والفايس والانستا وينهم» — ريلزات Instagram/Facebook لي تحقق منها البوت بنفسو (yt-dlp على الرابط الفردي، بلا دخول) تبان في الفيد
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const SO = require('../lib/social'); const FR = require('../lib/fresh');
const { startServer, tmp, KEY, chansOf } = require('./harness');
const now = Date.now(); const iso = (d) => new Date(now - d * 864e5).toISOString().replace(/\.\d+Z$/, 'Z');
const okD = () => true; const okR = () => null;
const ig = (o = {}) => ({ platform: 'instagram', id: 'DgqGzHCqMWF', url: 'https://www.instagram.com/reel/DgqGzHCqMWF/', account: 'Website Artificer', author: 'Website Artificer', domain: 'ai', title: 'How to Set Up Your ChatGPT Dot in 3 Steps', why: 'خطوات', published: iso(1), verified: true, verified_at: new Date(now - 3600e3).toISOString(), verified_by: 'bot', check: { method: 'yt-dlp-url', at: new Date(now - 3600e3).toISOString() }, ...o });
const fb = (o = {}) => ({ platform: 'facebook', id: '2117959185510783', url: 'https://www.facebook.com/reel/2117959185510783', account: 'Page', author: 'Page', domain: 'fin', title: 'ملخص مؤشرات البورصة', why: 'معلومة', published: iso(0.5), verified: true, verified_at: new Date(now - 3600e3).toISOString(), verified_by: 'bot', check: { method: 'yt-dlp-url', at: new Date(now - 3600e3).toISOString() }, ...o });

test('botItems: Instagram/Facebook show only when the bot verified the single URL (yt-dlp-url + verified + verified_at), with canonical URL and verified flags', () => {
  const r = SO.botItems({ items: [ig(), fb()] }, okD, okR, now);
  assert.strictEqual(r.items.length, 2); assert.strictEqual(r.rejected, 0);
  const [a, b] = r.items;
  assert.strictEqual(a.platform, 'instagram'); assert.strictEqual(a.url, 'https://www.instagram.com/reel/DgqGzHCqMWF/'); assert.strictEqual(a.verified, true); assert.ok(a.verifiedAt); assert.strictEqual(a.verifiedBy, 'bot'); assert.strictEqual(a.checkMethod, 'yt-dlp-url'); assert.strictEqual(a.older, false);
  assert.strictEqual(b.platform, 'facebook'); assert.strictEqual(b.url, 'https://www.facebook.com/reel/2117959185510783');
  const bad = [ig({ verified: false }), ig({ id: 'DgalA4TB4Me', url: 'https://www.instagram.com/reel/DgalA4TB4Me/', verified: undefined }), ig({ id: 'DgPVkYaPQRw', url: 'https://www.instagram.com/reel/DgPVkYaPQRw/', verified_at: undefined }),
    fb({ check: { method: 'manual-web', at: new Date(now).toISOString() } }), fb({ id: '2117959185510784', url: 'https://www.facebook.com/reel/2117959185510783' }),
    ig({ id: 'DgibWV1TubC', url: 'https://www.instagram.com/reel/DgibWV1TubC/', published: iso(60) }), ig({ id: 'DgPVkYaPQRx', url: 'https://www.instagram.com/p/SOMETHING/x' }), ig({ id: 'DgPVkYaPQRy', url: 'https://www.instagram.com/reel/DgPVkYaPQRy/', title: 'ربح مضمون 100% بلا مجهود' })];
  const rb = SO.botItems({ items: bad }, okD, (t) => (/ربح مضمون/.test(t) ? 'rules' : null), now);
  assert.strictEqual(rb.items.length, 0, 'unverified / wrong method / id mismatch / too old / rule hit are all dropped'); assert.strictEqual(rb.rejected, bad.length);
  // 14..45 days: shown but flagged older; TikTok path unchanged (no verified flag needed)
  const o = SO.botItems({ items: [ig({ published: iso(20) })] }, okD, okR, now).items[0]; assert.strictEqual(o.older, true);
  const tt = SO.botItems({ items: [{ platform: 'tiktok', id: '7711441873189031110', url: 'https://www.tiktok.com/@a_b/video/7711441873189031110', account: '@a_b', author: 'x', domain: 'ai', title: 't', published: iso(2), verified_by: 'bot', check: { method: 'yt-dlp-account-listing', at: new Date(now).toISOString() } }] }, okD, okR, now);
  assert.strictEqual(tt.items.length, 1); assert.strictEqual(tt.items[0].verified, undefined);
});

test('interleaveReels rotates TikTok → Instagram → Facebook across the reel slots, keeps each platform order, skips an empty platform, drops nothing', () => {
  const y = (i) => ({ platform: 'youtube', id: 'y' + i }); const r = (p, i) => ({ platform: p, id: p[0] + i });
  const list = [...Array.from({ length: 10 }, (_, i) => y(i)), r('tiktok', 1), r('tiktok', 2), r('tiktok', 3), r('instagram', 1), r('instagram', 2), r('facebook', 1)];
  const o = FR.interleaveReels(list); assert.strictEqual(o.length, list.length);
  const slots = o.map((x, i) => ((i + 1) % 3 === 0 ? x : null)).filter(Boolean).map((x) => x.platform[0]);
  assert.deepStrictEqual(slots, ['t', 'i', 'f', 't', 'i'], 'T I F T I in the reel slots'); assert.strictEqual(o[o.length - 1].platform, 'tiktok', 'the leftover reel goes to the end');
  for (const p of ['tiktok', 'instagram', 'facebook']) assert.deepStrictEqual(o.filter((x) => x.platform === p).map((x) => x.id), list.filter((x) => x.platform === p).map((x) => x.id));
  const noIg = FR.interleaveReels([...Array.from({ length: 6 }, (_, i) => y(i)), r('tiktok', 1), r('facebook', 1)]);
  assert.deepStrictEqual(noIg.filter((x, i) => (i + 1) % 3 === 0).map((x) => x.platform), ['tiktok', 'facebook']);
});

test('server: verified IG/FB bot reels appear for the private key between YouTube cards (1 in 3, rotating), carry cid + verified flags, hide for anonymous, and a seen one stays hidden', async () => {
  const dir = tmp('rilzat-p30-'); const cam = chansOf('cam');
  const vids = Array.from({ length: 12 }, (_, i) => ({ platform: 'youtube', id: 'ytvid00000' + String(i).padStart(2, '0'), title: 'CCTV guide step by step ' + i, channel: 'c', channelId: cam[0], domain: 'cam', published: new Date(now - i * 3 * 3600e3).toISOString(), duration: 600, short: false, stats: {} }));
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: vids, news: [] }));
  const tkk = { platform: 'tiktok', id: '7711441873189031110', url: 'https://www.tiktok.com/@ilyesderradji/video/7711441873189031110', account: '@ilyesderradji', author: 'x', domain: 'cam', title: 'نصيحة تجارة', why: 'تجربة', published: iso(3), verified_by: 'bot', check: { method: 'yt-dlp-account-listing', at: new Date().toISOString() } };
  const fx = path.join(dir, 'bot.json'); fs.writeFileSync(fx, JSON.stringify({ items: [tkk, ig({ domain: 'cam' }), fb({ domain: 'cam' }), ig({ id: 'DgalA4TB4Me', url: 'https://www.instagram.com/reel/DgalA4TB4Me/', domain: 'cam', verified: false, title: 'unverified one' })] }));
  const s = startServer(8870, dir, { SOCIAL_BOT_FIXTURE: fx }); const H = { 'x-vote-key': KEY };
  try {
    await s.ready();
    const f = (await s.call('/api/feed?tab=videos', { headers: H })).body;
    const reels = f.filter((x) => x.platform !== 'youtube'); assert.deepStrictEqual(reels.map((x) => x.platform).sort(), ['facebook', 'instagram', 'tiktok'], 'unverified IG is not shown');
    assert.deepStrictEqual(f.slice(0, 9).map((x) => x.platform).filter((p, i) => (i + 1) % 3 === 0), ['tiktok', 'instagram', 'facebook'], 'rotating T / IG / FB slots');
    const i1 = f.find((x) => x.platform === 'instagram'); assert.strictEqual(i1.cid, 'instagram:DgqGzHCqMWF'); assert.strictEqual(i1.verified, true); assert.ok(i1.verifiedAt);
    assert.strictEqual(f.find((x) => x.platform === 'facebook').cid, 'facebook:2117959185510783');
    assert.strictEqual((await s.call('/api/feed?tab=videos')).body.filter((x) => x.platform !== 'youtube').length, 0, 'anonymous visitors never get bot reels');
    await s.post(H, '/api/signal', { key: i1.key, type: 'watch', ms: 4000, seen: true });
    const g = (await s.call('/api/feed?tab=videos', { headers: H })).body;
    assert.ok(!g.some((x) => x.platform === 'instagram')); assert.strictEqual(g.filter((x) => x.platform === 'facebook').length, 1);
  } finally { await s.stop(); }
});

test('client: IG/FB cards get a fallback poster behind the iframe and a «حلّو في التطبيق» link (https instagram/facebook only, escaped, noopener)', () => {
  const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8'), css = fs.readFileSync(path.join(__dirname, '../public/app.css'), 'utf8');
  assert.ok(/const metaOk = \(it\) => .*instagram.*facebook.*https:/.test(app));
  assert.ok(/target="_blank" rel="noopener noreferrer">حلّو في التطبيق/.test(app) && app.includes('href="${esc(it.url)}"'));
  assert.ok(app.includes('${esc(it.title || \'\')}') && app.includes('${esc(it.channel || it.account || \'\')}'));
  assert.ok(/\$\{metaPoster\(it\)\}/.test(app) && /\$\{metaOpen\(it\)\}/.test(app));
  assert.ok(/\.sfall\{[^}]*z-index:3/.test(css) && /\.emb\{[^}]*z-index:4/.test(css) && /\.sf-open\{[^}]*z-index:7/.test(css), 'poster under the iframe, link above the covers');
  assert.ok(app.includes('https://www.instagram.com/${m[1]}/${m[2]}/embed/') && app.includes('https://www.facebook.com/plugins/video.php?href='), 'existing public embed URLs kept');
});
