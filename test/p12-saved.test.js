'use strict';
// F-30: المحفوظات متزامنة بين الأجهزة — المالك برك، تنظيف صارم، دمج بلا تكرار، تبقى بعد إعادة التشغيل، وما تبان في العرض العام
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const SV = require('../lib/saved');
const { startServer, tmp, KEY, ROOT } = require('./harness');

test('saved.clean rejects bad links/fields; merge is a keyed union, newest first, capped', () => {
  assert.strictEqual(SV.clean({ key: 'k', url: 'javascript:alert(1)' }), null);
  assert.strictEqual(SV.clean({ key: 'k', url: 'https://x.test/"><script>' }), null);
  assert.strictEqual(SV.clean({ key: 'k' }), null, 'no way back to the original ⇒ rejected');
  assert.strictEqual(SV.clean({ key: 'k', platform: 'myspace', id: 'a' }), null);
  assert.strictEqual(SV.clean({ key: 'k\u0000', url: 'https://x.test/' }), null);
  const c = SV.clean({ key: 'youtube:abc', platform: 'youtube', id: 'abc', title: 'T', phone: '0550000000', extra: { a: 1 }, savedAt: 'garbage' });
  assert.deepStrictEqual(Object.keys(c).sort(), ['id', 'key', 'kind', 'platform', 'savedAt', 'title'], 'unknown fields dropped');
  const st = { items: [] };
  SV.add(st, { key: 'a', url: 'https://a.test/', savedAt: '2026-12-01T00:00:00Z' });
  const r = SV.merge(st, [{ key: 'a', url: 'https://a.test/' }, { key: 'b', url: 'https://b.test/', savedAt: '2026-12-02T00:00:00Z' }, { key: 'bad', url: 'ftp://x' }]);
  assert.deepStrictEqual([r.added, st.items.map((x) => x.key)], [1, ['b', 'a']]);
  assert.strictEqual(SV.merge(st, new Array(SV.MAX + 1).fill({})).ok, false);
  for (let i = 0; i < SV.MAX + 20; i++) SV.add(st, { key: 'n' + i, url: 'https://n.test/' + i });
  assert.strictEqual(st.items.length, SV.MAX); assert.strictEqual(st.items[0].key, 'n' + (SV.MAX + 19));
});

test('API /api/saved: owner-only, add/remove/merge, survives restart, export includes it, public feed unaffected', async () => {
  const dir = tmp('rz-saved-'); let s = startServer(8851, dir);
  try {
    await s.ready();
    assert.strictEqual((await s.call('/api/saved')).status, 403, 'anonymous read');
    assert.strictEqual((await s.post({}, '/api/saved', { op: 'add', item: { key: 'x', url: 'https://x.test/' } })).status, 403, 'anonymous write');
    const h = await s.login();
    assert.deepStrictEqual((await s.call('/api/saved', { headers: h })).body, { items: [] });
    let r = await s.post(h, '/api/saved', { op: 'add', item: { key: 'youtube:v1', platform: 'youtube', id: 'v1', title: 'Phone' } });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.persisted, true);
    assert.strictEqual((await s.post(h, '/api/saved', { op: 'add', item: { key: 'x', url: 'javascript:1' } })).status, 400);
    assert.strictEqual((await s.post(h, '/api/saved', { op: 'nuke' })).status, 400);
    // جهاز ثاني بالمفتاح القديم يدمج قائمتو
    r = await s.post({ 'x-vote-key': KEY }, '/api/saved', { op: 'merge', items: [{ key: 'news:https://n.test/1', kind: 'news', url: 'https://n.test/1', title: 'N' }, { key: 'youtube:v1', platform: 'youtube', id: 'v1' }] });
    assert.deepStrictEqual(r.body.items.map((x) => x.key).sort(), ['news:https://n.test/1', 'youtube:v1']);
    r = await s.post(h, '/api/saved', { op: 'remove', key: 'youtube:v1' });
    assert.deepStrictEqual(r.body.items.map((x) => x.key), ['news:https://n.test/1']);
    const ex = await s.call('/api/export', { headers: h }); assert.deepStrictEqual(ex.body.saved.items.map((x) => x.key), ['news:https://n.test/1']);
    const pub = await s.call('/api/feed?tab=news'); assert.ok(!JSON.stringify(pub.body).includes('n.test/1'), 'saves never leak into public feed');
    await s.stop(); s = startServer(8851, dir); await s.ready();
    const h2 = await s.login();
    assert.deepStrictEqual((await s.call('/api/saved', { headers: h2 })).body.items.map((x) => x.key), ['news:https://n.test/1'], 'persisted across restart');
    // حذف ذاكرة التعلم ما يمسّش المحفوظات (كيما راهو مكتوب في الواجهة)
    await s.post(h2, '/api/forget', { confirm: 'احذف' });
    assert.strictEqual((await s.call('/api/saved', { headers: h2 })).body.items.length, 1);
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('UI wiring: toggleSave/unsave sync to server, merge on boot and after login, forget prompt says saves stay', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  for (const t of ["savedRemote({ op: 'add', item: S.saved[0] })", "savedRemote({ op: 'remove', key: it.key })", "savedRemote({ op: 'remove', key: b.dataset.k })", "op: 'merge', items: local", 'renderAll();\n  pullSaved();', '(المجالات والروابط والمحفوظات يبقاو)']) assert.ok(app.includes(t), t);
});

test('login: feed refresh failure is surfaced (review #16 backlog), not swallowed', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.ok(!app.includes("try { await loadFeeds(); renderAll(); } catch {} pullSaved();"), 'empty catch removed');
  assert.ok(app.includes("دخلت، بصح الفيد ما تجددش"));
});
