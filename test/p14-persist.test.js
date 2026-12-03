'use strict';
// مسار ضياع البيانات: تصويت على عنصر خرج من الكاش كان يتنحّى بصمت ويرجع persisted:true. درك يتسجل بالحد الأدنى.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { startServer, tmp, KEY, ROOT } = require('./harness');
const BK = require('../lib/backup');

test('vote on an item not in cache is recorded (partial), survives restart, and clear still removes it', async () => {
  const dir = tmp('rz-persist-'); let s = startServer(8852, dir);
  try {
    await s.ready(); const h = await s.login();
    let r = await s.post(h, '/api/feedback', { vote: 'like', key: 'youtube:not-in-cache' });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.persisted, true); assert.strictEqual(r.body.votes, 1, 'vote really stored');
    r = await s.post({ 'x-vote-key': KEY }, '/api/feedback', { vote: 'dislike', reason: 'shallow', key: 'news:https://gone.test/a' });
    assert.strictEqual(r.body.votes, 2);
    await s.stop(); s = startServer(8852, dir); await s.ready();
    const h2 = await s.login();
    const v = (await s.call('/api/votes', { headers: h2 })).body;
    assert.deepStrictEqual(v, { 'youtube:not-in-cache': 'like', 'news:https://gone.test/a': 'dislike' }, 'persisted across restart');
    const ex = (await s.call('/api/export', { headers: h2 })).body;
    const rec = ex.feedback.votes.find((x) => x.key === 'news:https://gone.test/a');
    assert.deepStrictEqual([rec.kind, rec.reason, rec.partial], ['news', 'shallow', true]);
    const vr = BK.validate({ feedback: ex.feedback, signals: ex.signals, prefs: ex.prefs }, { modes: require('../lib/rank').MODES, codeOk: () => true }); assert.ok(vr.ok, String(vr.error) + ' ' +'partial records pass backup validation (restore works)');
    r = await s.post(h2, '/api/feedback', { vote: 'clear', key: 'youtube:not-in-cache' }); assert.strictEqual(r.body.votes, 1);
    assert.strictEqual((await s.post({}, '/api/feedback', { vote: 'like', key: 'youtube:x' })).status, 403, 'still owner-only');
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('backup validator rejects a malformed partial flag', () => {
  const ts = Date.now();
  assert.strictEqual(BK.validate({ feedback: { votes: [{ key: 'k', vote: 'like', ts, partial: 'yes' }] }, signals: { items: [] }, prefs: {} }).ok, false);
});

test('settings shows how many signals were not recorded when logged out', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.ok(app.includes("${needKey() ? `<p class=\"note\" role=\"status\">ما راكش داخل: ${+(S.sigDropped || 0)} إشارة"));
});
