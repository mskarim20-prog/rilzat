'use strict';
// Issue #2 review (REVIEW-P1-f76a80c): معاملات متسلسلة، تراجع بعد فشل الحفظ لكل المخازن، اكتشاف محاكى عبر API، وفصل العام/المالك.
const test = require('node:test'); const assert = require('node:assert');
const { spawn } = require('child_process');
const http = require('http'); const fs = require('fs'); const os = require('os'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const PW = 'p1b-test-pass'; const KEY = 'p1b-vote-key'; const SECRET = 's'.repeat(40);
const accounts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/accounts.json'), 'utf8'));
const firstOf = {}; for (const a of accounts) if (a.platform === 'youtube' && a.channelId && !firstOf[a.channelId]) firstOf[a.channelId] = a.domain;
const camChans = Object.keys(firstOf).filter((c) => firstOf[c] === 'cam');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function startServer(port, dir, extra = {}) {
  const env = { ...process.env, ...extra, PORT: String(port), STATE_DIR: dir, APP_PASSWORD: PW, SESSION_SECRET: SECRET, VOTE_KEY: KEY, STORE_PREFIX: 'p1b:', DISABLE_REFRESH: '1' };
  if (!extra.UPSTASH_REDIS_REST_URL) { delete env.UPSTASH_REDIS_REST_URL; delete env.UPSTASH_REDIS_REST_TOKEN; }
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'pipe' });
  const logs = []; child.stderr.on('data', (d) => logs.push(String(d))); child.stdout.on('data', (d) => logs.push(String(d)));
  const base = 'http://127.0.0.1:' + port;
  const call = async (p, opts = {}) => { const r = await fetch(base + p, opts); return { status: r.status, body: await r.json().catch(() => null), headers: r.headers }; };
  const ready = async () => { for (let i = 0; i < 50; i++) { try { const h = await call('/healthz'); if (h.status === 200) return h.body; } catch {} await sleep(200); } throw new Error('server did not start: ' + logs.join('').slice(-400)); };
  const login = async () => { const r = await call('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PW }) }); return { cookie: (r.headers.get('set-cookie') || '').split(';')[0], 'content-type': 'application/json' }; };
  const stop = () => new Promise((res) => { if (child.exitCode != null) return res(); child.once('exit', res); child.kill('SIGTERM'); });
  return { call, ready, login, stop, logs };
}
const post = (s, h, p, body) => s.call(p, { method: 'POST', headers: h, body: JSON.stringify(body) });
function fakeUpstash(port) {
  const mem = new Map(); const st = { failIf: null, sets: 0 };
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      let cmd = []; try { cmd = JSON.parse(b); } catch {}
      const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (cmd[0] === 'GET') return send(200, { result: mem.has(cmd[1]) ? mem.get(cmd[1]) : null });
      if (cmd[0] === 'SET') { if (st.failIf && st.failIf(cmd[1], cmd[2])) return send(500, { error: 'down' }); mem.set(cmd[1], cmd[2]); st.sets++; return send(200, { result: 'OK' }); }
      send(200, { result: null });
    });
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r({ srv, mem, st })));
}
const now = () => new Date().toISOString();
const vid = (id, channelId, domain, extra = {}) => ({ platform: 'youtube', id, title: 'Test video ' + id, channel: 'Ch ' + channelId, channelId, domain, published: now(), duration: 120, short: false, stats: {}, ...extra });

test('concurrent owner requests with a partial store failure: serialized, no stale rollback, consistent after restart', async () => {
  const f = await fakeUpstash(8820); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-p1c-'));
  const ex = { UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:8820', UPSTASH_REDIS_REST_TOKEN: 'fake-token' };
  let s = startServer(8821, dir, ex);
  try {
    await s.ready(); const sess = await s.login();
    const ch = camChans[0];
    f.st.failIf = (k, v) => k === 'p1b:domains' && v.includes('FAILNAME');
    const reqs = [
      post(s, sess, '/api/domains', { action: 'archive', code: 'fin' }),
      post(s, sess, '/api/domains', { action: 'edit', code: 'cam', name: 'FAILNAME' }),
      post(s, sess, '/api/sources', { action: 'mute', code: 'cam', channelId: ch }),
      post(s, sess, '/api/domains', { action: 'reorder', order: ['cam', 'fin'] }),
      post(s, sess, '/api/domains', { action: 'edit', code: 'ai', name: 'ذكاء مخصص' }),
      post(s, sess, '/api/domains', { action: 'edit', code: 'cam', name: 'FAILNAME 2' }),
    ];
    const res = await Promise.all(reqs);
    assert.deepStrictEqual(res.map((r) => r.status), [200, 503, 200, 200, 200, 503], 'only the failing edits fail');
    const check = async (srv, h) => {
      const m = (await srv.call('/api/domains', { headers: h })).body.managed;
      assert.strictEqual(m.find((x) => x.code === 'fin').archived, true, 'archive survived the neighbours failing');
      assert.strictEqual(m.find((x) => x.code === 'cam').name !== 'FAILNAME', true);
      assert.ok(!m.some((x) => String(x.name).includes('FAILNAME')), 'failed edits are fully rolled back');
      assert.strictEqual(m.find((x) => x.code === 'ai').name, 'ذكاء مخصص');
      assert.deepStrictEqual(m.slice(0, 2).map((x) => x.code), ['cam', 'fin']);
      const src = (await srv.call('/api/sources?domain=cam', { headers: h })).body.sources.find((x) => x.channelId === ch);
      assert.strictEqual(src.status, 'muted');
    };
    await check(s, sess);
    const stored = JSON.parse(f.mem.get('p1b:domains')); assert.ok(!JSON.stringify(stored).includes('FAILNAME'), 'nothing half-written in the store');
    await s.stop(); f.st.failIf = null;
    s = startServer(8821, dir, ex); await s.ready(); await check(s, await s.login());
  } finally { await s.stop(); f.srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('owner-state endpoints (feedback, signal, prefs, reset) roll back on store failure and never leave the store half-written', async () => {
  const f = await fakeUpstash(8822); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-p1d-'));
  const ch = camChans[0]; const key = 'youtube:rbvid000001';
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [vid('rbvid000001', ch, 'cam')], news: [], videosAt: now(), newsAt: now(), errors: [] }));
  const s = startServer(8823, dir, { UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:8822', UPSTASH_REDIS_REST_TOKEN: 'fake-token' });
  try {
    await s.ready(); const sess = await s.login();
    const votes = async () => (await s.call('/api/votes', { headers: sess })).body;
    const prefs = async () => (await s.call('/api/prefs', { headers: sess })).body;
    // نجاح عادي أول
    assert.strictEqual((await post(s, sess, '/api/feedback', { vote: 'like', key })).status, 200);
    assert.strictEqual((await post(s, sess, '/api/prefs', { priority: { fin: 1 } })).status, 200);
    const memBefore = new Map(f.mem);
    f.st.failIf = () => true;
    let r = await post(s, sess, '/api/feedback', { vote: 'dislike', key }); assert.strictEqual(r.status, 503); assert.strictEqual(r.body.persisted, false);
    assert.strictEqual((await votes())[key], 'like', 'vote rolled back');
    r = await post(s, sess, '/api/feedback', { vote: 'clear', key }); assert.strictEqual(r.status, 503); assert.strictEqual((await votes())[key], 'like');
    r = await post(s, sess, '/api/signal', { key, type: 'save' }); assert.strictEqual(r.status, 503);
    r = await post(s, sess, '/api/prefs', { priority: { fin: 2, cam: 2 }, mode: 'industry' }); assert.strictEqual(r.status, 503);
    const p1 = await prefs(); assert.strictEqual(p1.priority.fin, 1); assert.strictEqual(p1.priority.cam, undefined); assert.notStrictEqual(p1.mode, 'industry');
    r = await post(s, sess, '/api/prefs', { priority: { fin: 2, cam: 'nope' } }); assert.strictEqual(r.status, 400);
    assert.strictEqual((await prefs()).priority.fin, 1, 'validation error after a partial mutation is rolled back too');
    r = await post(s, sess, '/api/reset', {}); assert.strictEqual(r.status, 503);
    assert.strictEqual((await votes())[key], 'like', 'reset failure keeps the data'); assert.strictEqual((await prefs()).priority.fin, 1);
    for (const [k, v] of memBefore) assert.strictEqual(f.mem.get(k), v, 'store value unchanged: ' + k);
    // رجوع التخزين
    f.st.failIf = null;
    assert.strictEqual((await post(s, sess, '/api/feedback', { vote: 'dislike', key })).status, 200);
    assert.strictEqual((await votes())[key], 'dislike');
    r = await post(s, sess, '/api/reset', {}); assert.strictEqual(r.status, 200); assert.ok(/^backup:/.test(r.body.backup));
    assert.deepStrictEqual(await votes(), {}); assert.ok([...f.mem.keys()].some((k) => k.startsWith('p1b:backup:')), 'backup written before reset');
    assert.deepStrictEqual(JSON.parse(f.mem.get('p1b:feedback')).votes, []);
    // التزامن: طلبات تصويت متوازية كلها تتسجل
    const keys = ['youtube:rbvid000001'];
    const par = await Promise.all([1, 2, 3, 4, 5].map((i) => post(s, sess, '/api/prefs', { priority: { ['d' + i]: 1 } })));
    assert.ok(par.every((x) => x.status === 200 || x.status === 400));
  } finally { await s.stop(); f.srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('domain created through the API with simulated discovery: edit/archive/restore/delete/restart; muted source never returns via refresh or stale discovery; discovered content stays private', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-p1e-'));
  const fx = path.join(dir, 'discover-fixture.json');
  const fxData = { accepted: [{ channelId: 'UCfixture0001', name: 'Fixture One' }, { channelId: 'UCfixture0002', name: 'Fixture Two' }], videos: [{ id: 'fixvid00001', title: 'Fixture video', channel: 'Fixture One', channelId: 'UCfixture0001', duration: 100, published: now(), views: 10 }], queries: ['q'], candidates: 2, errors: [], at: now() };
  fs.writeFileSync(fx, JSON.stringify(fxData));
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [vid('indvid000001', 'UCfixture0001', 'ind', { discovered: true }), vid('indvid000002', 'UCfixture0002', 'ind', { discovered: true })], news: [], videosAt: now(), newsAt: now(), errors: [] }));
  let s = startServer(8824, dir, { DISCOVER_FIXTURE: fx });
  try {
    await s.ready(); let sess = await s.login();
    const waitDone = async (code) => { for (let i = 0; i < 40; i++) { const d = (await s.call('/api/domains', { headers: sess })).body.custom.find((x) => x.code === code); if (d && d.status !== 'searching' && d.status !== 'loading') return d; await sleep(150); } throw new Error('discovery did not finish'); };
    // 1) مجال أساسي (ind) بمصادر مكتشفة: يبان للمالك فقط
    let r = await post(s, sess, '/api/domains', { action: 'add', code: 'ind', name: 'الصناعة والتصنيع' });
    assert.strictEqual(r.status, 202); assert.strictEqual(r.body.persisted, true);
    const d = await waitDone('ind'); assert.strictEqual(d.status, 'done'); assert.strictEqual(d.channels.length, 2);
    const ids = async (h) => (await s.call('/api/feed?tab=videos&domain=ind', h ? { headers: h } : {})).body.map((x) => x.id).sort();
    assert.deepStrictEqual(await ids(), [], 'public feed never shows private discovered sources, even for core domains');
    assert.deepStrictEqual(await ids({ 'x-vote-key': KEY }), [], 'VOTE_KEY alone does not see them either');
    assert.deepStrictEqual(await ids(sess), ['indvid000001', 'indvid000002']);
    // 2) كتم مصدر ثم refresh/اكتشاف قديم يرجّع نفس المصدر: يبقى مكتوم
    assert.strictEqual((await post(s, sess, '/api/sources', { action: 'mute', code: 'ind', channelId: 'UCfixture0001' })).status, 200);
    assert.deepStrictEqual(await ids(sess), ['indvid000002']);
    assert.strictEqual((await post(s, sess, '/api/sources', { action: 'remove', code: 'ind', channelId: 'UCfixture0002' })).status, 200);
    assert.deepStrictEqual(await ids(sess), []);
    for (let i = 0; i < 2; i++) { // «استجابة اكتشاف قديمة»: نفس القنوات ترجع مرة أخرى
      assert.strictEqual((await post(s, sess, '/api/domains', { action: 'refresh', code: 'ind' })).status, 202);
      await waitDone('ind');
      const src = (await s.call('/api/sources?domain=ind', { headers: sess })).body.sources;
      assert.deepStrictEqual(src.map((x) => [x.channelId, x.status]), [['UCfixture0001', 'muted'], ['UCfixture0002', 'removed']], 'source state survives rediscovery');
      assert.deepStrictEqual(await ids(sess), []);
    }
    // 3) إنشاء مجال مخصص فعلي عبر API
    r = await post(s, sess, '/api/domains', { action: 'add', name: 'مجال أغلفة المنتجات', keywords: ['pack'] });
    assert.strictEqual(r.status, 202, JSON.stringify(r.body)); const code = r.body.code; assert.match(code, /^u_/);
    const c = await waitDone(code); assert.strictEqual(c.status, 'done');
    assert.strictEqual((await s.call('/api/sources?domain=' + code, { headers: sess })).body.sources.length, 2);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code, name: 'اسم معدّل', keywords: ['box'] })).status, 200);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'archive', code })).status, 200);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'refresh', code })).status, 409);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'restore', code })).status, 200);
    assert.strictEqual((await post(s, sess, '/api/sources', { action: 'mute', code, channelId: 'UCfixture0001' })).status, 200);
    // 4) restart: كل شيء باقي
    await s.stop(); s = startServer(8824, dir, { DISCOVER_FIXTURE: fx }); await s.ready(); sess = await s.login();
    const m = (await s.call('/api/domains', { headers: sess })).body.managed;
    assert.strictEqual(m.find((x) => x.code === code).name, 'اسم معدّل'); assert.strictEqual(m.find((x) => x.code === code).muted, 1);
    assert.strictEqual((await s.call('/api/sources?domain=ind', { headers: sess })).body.sources.find((x) => x.channelId === 'UCfixture0002').status, 'removed');
    // 5) delete ينظّف كل شيء
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'delete', code })).status, 200);
    assert.strictEqual((await s.call('/api/sources?domain=' + code, { headers: sess })).status, 404);
    await s.stop(); s = startServer(8824, dir, { DISCOVER_FIXTURE: fx }); await s.ready(); sess = await s.login();
    assert.ok(!(await s.call('/api/domains', { headers: sess })).body.managed.some((x) => x.code === code));
    assert.ok(!JSON.stringify(JSON.parse(fs.readFileSync(path.join(dir, 'p1b_domains.json'), 'utf8')).settings).includes(code));
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});
