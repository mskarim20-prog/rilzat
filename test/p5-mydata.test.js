'use strict';
// بياناتي (F-15 / F-23): تصدير، نسخ احتياطية مفهرسة، استرجاع قابل للرجوع، حذف فعلي
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { startServer, tmp, chansOf, vid, KEY } = require('./harness');

test('API mydata: owner-only export/backups/restore/forget, persistence, reversible restore, real deletion', async () => {
  const dir = tmp('rilzat-p5-'); const [c1] = chansOf('cam');
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [vid('ccccccccccc', c1, 'cam')], news: [] }));
  let s = startServer(8834, dir);
  try {
    await s.ready(); const sess = await s.login(); const keyH = { 'x-vote-key': KEY };
    for (const h of [{}, keyH]) {
      for (const p of ['/api/backups', '/api/export']) assert.strictEqual((await s.call(p, { headers: h })).status, 403, p);
      for (const p of ['/api/restore', '/api/forget']) assert.strictEqual((await s.post(h, p, { key: 'x', confirm: 'احذف' })).status, 403, p);
    }
    const key = 'youtube:ccccccccccc';
    assert.strictEqual((await s.post(sess, '/api/feedback', { vote: 'like', key })).status, 200);
    assert.strictEqual((await s.post(sess, '/api/prefs', { mode: 'china' })).status, 200);
    // export
    const ex = await s.call('/api/export', { headers: sess });
    assert.strictEqual(ex.status, 200); assert.match(ex.headers.get('content-disposition'), /attachment; filename="rilzat-export-/);
    assert.strictEqual(ex.body.feedback.votes.length, 1); assert.strictEqual(ex.body.prefs.mode, 'china');
    const exTxt = JSON.stringify(ex.body); for (const secret of ['h-test-pass', 'h-vote-key', 'hhhhhhhhhh']) assert.ok(!exTxt.includes(secret), 'no secrets in export');
    // reset ⇒ backup indexed
    let r = await s.post(sess, '/api/reset', {}); assert.strictEqual(r.status, 200);
    let bl = (await s.call('/api/backups', { headers: sess })).body.list; assert.strictEqual(bl.length, 1); assert.strictEqual(bl[0].votes, 1); assert.strictEqual(bl[0].key, r.body.backup);
    assert.strictEqual((await s.call('/api/votes', { headers: sess })).body[key], undefined);
    // restore: unknown key 404, real key restores + backs up current state
    assert.strictEqual((await s.post(sess, '/api/restore', { key: 'backup:1' })).status, 404);
    assert.strictEqual((await s.post(sess, '/api/restore', { key: '../../etc/passwd' })).status, 404);
    r = await s.post(sess, '/api/restore', { key: bl[0].key }); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.votes, 1);
    assert.strictEqual((await s.call('/api/votes', { headers: sess })).body[key], 'like');
    assert.strictEqual((await s.call('/api/prefs', { headers: sess })).body.mode, 'china');
    bl = (await s.call('/api/backups', { headers: sess })).body.list; assert.strictEqual(bl.length, 2, 'restore created a backup of the current state');
    // restart keeps the index
    await s.stop(); s = startServer(8834, dir); await s.ready(); const sess2 = await s.login();
    assert.strictEqual((await s.call('/api/backups', { headers: sess2 })).body.list.length, 2);
    // forget: needs exact confirmation, then deletes votes/signals/prefs/backups and the files
    assert.strictEqual((await s.post(sess2, '/api/forget', { confirm: 'yes' })).status, 400);
    r = await s.post(sess2, '/api/forget', { confirm: 'احذف' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.deleted.backups, 2);
    assert.deepStrictEqual((await s.call('/api/votes', { headers: sess2 })).body, {});
    assert.strictEqual((await s.call('/api/backups', { headers: sess2 })).body.list.length, 0);
    await new Promise((res) => setTimeout(res, 200));
    assert.ok(!fs.readdirSync(dir).some((f) => /backup:/.test(f)), 'backup files really deleted');
    const log = path.join(dir, 'feedback.jsonl'); assert.ok(!fs.existsSync(log) || fs.readFileSync(log, 'utf8') === '', 'feedback log cleared');
  } finally { await s.stop(); }
});

test('backup index keeps at most 10 and deletes the oldest only after success', async () => {
  const dir = tmp('rilzat-p5b-'); fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [], news: [] }));
  const s = startServer(8835, dir);
  try {
    await s.ready(); const sess = await s.login();
    for (let i = 0; i < 12; i++) { assert.strictEqual((await s.post(sess, '/api/reset', {})).status, 200); await new Promise((r) => setTimeout(r, 3)); }
    assert.strictEqual((await s.call('/api/backups', { headers: sess })).body.list.length, 10);
    await new Promise((res) => setTimeout(res, 200));
    assert.strictEqual(fs.readdirSync(dir).filter((f) => /backup:/.test(f)).length, 10);
  } finally { await s.stop(); }
});

test('UI: my-data sheet with export, restore and confirmed delete', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  for (const t of ["case 'mydata'", "case 'restore'", "case 'forget'", 'href="/api/export" download', "'احذف'"]) assert.ok(app.includes(t), t);
});
