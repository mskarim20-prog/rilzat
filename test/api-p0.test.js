'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { spawn } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const PORT = 8811; const BASE = 'http://127.0.0.1:' + PORT;
const PW = 'p0-test-pass'; const KEY = 'p0-vote-key'; const SECRET = 's'.repeat(40);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-p0-'));
let child;
const noUpstash = () => { const e = { ...process.env }; delete e.UPSTASH_REDIS_REST_URL; delete e.UPSTASH_REDIS_REST_TOKEN; return e; }; // التستات ما تكتبش في Upstash الحقيقي
const json = async (p, opts = {}) => {
  const r = await fetch(BASE + p, opts);
  const body = await r.json().catch(() => null);
  return { status: r.status, body, headers: r.headers };
};
test('P0 API auth, persist flags, validation (spawned server)', async (t) => {
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...noUpstash(), PORT: String(PORT), STATE_DIR: dir, APP_PASSWORD: PW, SESSION_SECRET: SECRET, VOTE_KEY: KEY, STORE_PREFIX: 'p0:', TRUST_PROXY_HOPS: '1' },
    stdio: 'pipe',
  });
  const logs = []; child.stderr.on('data', (d) => logs.push(String(d))); child.stdout.on('data', (d) => logs.push(String(d)));
  t.after(() => { try { child.kill('SIGTERM'); } catch {} });
  let up = false;
  for (let i = 0; i < 40; i++) { try { const h = await json('/healthz'); if (h.status === 200 && h.body && h.body.ok) { up = true; break; } } catch {} await new Promise((r) => setTimeout(r, 200)); }
  assert.ok(up, 'server did not start: ' + logs.join('').slice(-400));

  const anon = await json('/api/domains');
  assert.strictEqual(anon.status, 403, 'GET domains is no longer public');

  const keyHdr = { 'x-vote-key': KEY, 'content-type': 'application/json' };
  assert.strictEqual((await json('/api/prefs', { headers: keyHdr })).status, 403, 'VOTE_KEY cannot read prefs');
  assert.strictEqual((await json('/api/insights', { headers: keyHdr })).status, 403, 'VOTE_KEY cannot read insights');
  assert.strictEqual((await json('/api/domains', { headers: keyHdr })).status, 403, 'VOTE_KEY cannot read domains');
  assert.strictEqual((await json('/api/reset', { method: 'POST', headers: keyHdr, body: '{}' })).status, 403, 'VOTE_KEY cannot reset');

  // login
  const login = await json('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PW }) });
  assert.strictEqual(login.status, 200);
  const ck = (login.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(ck.startsWith('rz_s='));
  const sess = { cookie: ck, 'content-type': 'application/json' };

  assert.strictEqual((await json('/api/prefs', { headers: sess })).status, 200);
  assert.strictEqual((await json('/api/domains', { headers: sess })).status, 200);

  const badKw = await json('/api/domains', { method: 'POST', headers: sess, body: JSON.stringify({ action: 'add', name: 'تغليف آمن', keywords: 'not-array' }) });
  assert.strictEqual(badKw.status, 400);
  const badCode = await json('/api/domains', { method: 'POST', headers: sess, body: JSON.stringify({ action: 'pause', code: '../etc' }) });
  assert.strictEqual(badCode.status, 400);
  const badPrio = await json('/api/prefs', { method: 'POST', headers: sess, body: JSON.stringify({ priority: { fin: 'nope' } }) });
  assert.strictEqual(badPrio.status, 400);

  const badCookie = await json('/api/prefs', { headers: { cookie: 'rz_s=not-valid', 'content-type': 'application/json' } });
  assert.strictEqual(badCookie.status, 403);

  const meta = await json('/api/meta');
  assert.ok(Array.isArray(meta.body.domains));
  assert.ok(meta.body.domains.every((d) => !String(d[0] || d).startsWith('u_')), 'public meta hides custom domains');
  assert.strictEqual(meta.body.authed, false);

  const feed = await json('/api/feed');
  assert.strictEqual(feed.status, 200);
  if (Array.isArray(feed.body) && feed.body.length) assert.ok(feed.body.every((x) => x.myVote == null));
});
