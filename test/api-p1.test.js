'use strict';
// P1 (Issue #2): دورة حياة المجالات + إدارة المصادر عبر سيرفر مُشغّل فعلا. ما يتصل بحتى شبكة خارجية (DISABLE_REFRESH، Upstash مزيّف محلي).
const test = require('node:test'); const assert = require('node:assert');
const { spawn } = require('child_process');
const http = require('http'); const fs = require('fs'); const os = require('os'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const PW = 'p1-test-pass'; const KEY = 'p1-vote-key'; const SECRET = 's'.repeat(40);
const accounts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/accounts.json'), 'utf8'));
const firstOf = {}; for (const a of accounts) if (a.platform === 'youtube' && a.channelId && !firstOf[a.channelId]) firstOf[a.channelId] = a.domain;
const camChans = Object.keys(firstOf).filter((c) => firstOf[c] === 'cam');
const finChans = Object.keys(firstOf).filter((c) => firstOf[c] === 'fin');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function startServer(port, dir, extra = {}) {
  const env = { ...process.env, ...extra, PORT: String(port), STATE_DIR: dir, APP_PASSWORD: PW, SESSION_SECRET: SECRET, VOTE_KEY: KEY, STORE_PREFIX: 'p1:', DISABLE_REFRESH: '1' };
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

test('P1 lifecycle + sources: auth, validation, effects on meta/feed, persistence across restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-p1-'));
  const ch = camChans[0]; const ch2 = camChans[1]; const fch = finChans[0];
  assert.ok(ch && ch2 && fch, 'fixtures need catalog channels');
  const now = new Date().toISOString();
  const vid = (id, channelId, domain) => ({ platform: 'youtube', id, title: 'Test video ' + id, channel: 'Ch ' + channelId, channelId, domain, published: now, duration: 120, short: false, stats: {} });
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [vid('aaaaaaaaaa1', ch, 'cam'), vid('aaaaaaaaaa2', ch2, 'cam'), vid('aaaaaaaaaa3', fch, 'fin')], news: [], videosAt: now, newsAt: now, errors: [] }));
  let s = startServer(8812, dir);
  try {
    const h = await s.ready(); assert.strictEqual(h.ready, true);
    const sess = await s.login(); const keyH = { 'x-vote-key': KEY, 'content-type': 'application/json' };
    const anonIds = async () => (await s.call('/api/feed?tab=videos')).body.map((x) => x.id).sort();
    const feedCodes = async () => { const f = await s.call('/api/feed?tab=videos', { headers: sess }); return f.body.map((x) => x.id); };

    // 1) الدخول: بلا جلسة (حتى بالمفتاح القديم) كل الجديد ممنوع
    for (const [m, p, b] of [['GET', '/api/sources?domain=cam'], ['POST', '/api/sources', { action: 'mute', code: 'cam', channelId: ch }], ['POST', '/api/domains', { action: 'archive', code: 'fin' }], ['POST', '/api/domains', { action: 'edit', code: 'fin', name: 'مالية' }], ['POST', '/api/domains', { action: 'reorder', order: ['cam'] }]]) {
      for (const hd of [{ 'content-type': 'application/json' }, keyH]) {
        const r = await s.call(p, { method: m, headers: hd, body: b ? JSON.stringify(b) : undefined });
        assert.strictEqual(r.status, 403, m + ' ' + p);
      }
    }
    assert.deepStrictEqual((await feedCodes()).sort(), ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3']);

    // 2) قائمة المصادر
    const bad = await s.call('/api/sources?domain=../x', { headers: sess }); assert.strictEqual(bad.status, 400);
    assert.strictEqual((await s.call('/api/sources?domain=zzz', { headers: sess })).status, 404);
    const sl = await s.call('/api/sources?domain=cam', { headers: sess });
    assert.strictEqual(sl.status, 200); assert.ok(sl.body.sources.some((x) => x.channelId === ch && x.status === 'active' && x.origin === 'catalog'));
    assert.ok(!sl.body.sources.some((x) => x.channelId === fch), 'sources are scoped to their domain');

    // 3) كتم / إلغاء كتم / حذف / استرجاع + أثرها على الفيد
    const act = (a, c = ch, code = 'cam') => post(s, sess, '/api/sources', { action: a, code, channelId: c });
    let r = await act('mute'); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.persisted, true);
    assert.deepStrictEqual((await feedCodes()).sort(), ['aaaaaaaaaa2', 'aaaaaaaaaa3']);
    assert.deepStrictEqual(await anonIds(), ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3'], 'owner mute never changes the public feed');
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos', { headers: keyH })).body.map((x) => x.id).sort(), ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3'], 'VOTE_KEY alone does not get owner view effects');
    assert.strictEqual((await s.call('/api/sources?domain=cam', { headers: sess })).body.sources.find((x) => x.channelId === ch).status, 'muted');
    assert.strictEqual((await act('unmute')).status, 200); assert.ok((await feedCodes()).includes('aaaaaaaaaa1'));
    assert.strictEqual((await act('remove')).status, 200); assert.ok(!(await feedCodes()).includes('aaaaaaaaaa1'));
    assert.strictEqual((await act('mute')).status, 409);
    assert.strictEqual((await act('restore')).status, 200); assert.ok((await feedCodes()).includes('aaaaaaaaaa1'));
    assert.strictEqual((await act('mute', fch, 'cam')).status, 404, 'channel from another domain');
    assert.strictEqual((await act('boom')).status, 400);
    assert.strictEqual((await act('mute', 'bad id!')).status, 400);
    assert.strictEqual((await post(s, sess, '/api/sources', { action: 'mute', code: '../x', channelId: ch })).status, 400);
    assert.strictEqual((await post(s, sess, '/api/sources', { action: 'mute', code: 'zzz', channelId: ch })).status, 404);
    // legacy removeSource action goes through the same path
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'removeSource', code: 'cam', channelId: ch2 })).status, 404, 'legacy action needs a custom/entry domain');

    const finName0 = (await s.call('/api/meta')).body.domains.find(([c]) => c === 'fin')[1];
    // 4) تعديل (اسم مجال أساسي) + قواعد المحتوى + التحقق
    r = await post(s, sess, '/api/domains', { action: 'edit', code: 'fin', name: 'المال والأعمال' }); assert.strictEqual(r.status, 200);
    let meta = await s.call('/api/meta', { headers: sess }); assert.strictEqual(meta.body.domains.find(([c]) => c === 'fin')[1], 'المال والأعمال');
    assert.strictEqual((await s.call('/api/meta')).body.domains.find(([c]) => c === 'fin')[1], finName0, 'public meta never shows the owner rename');
    assert.strictEqual((await s.call('/api/meta', { headers: keyH })).body.domains.find(([c]) => c === 'fin')[1], finName0, 'VOTE_KEY meta is public too');
    for (const name of ['', 'a', 5, 'x'.repeat(81)]) assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'fin', name })).status, 400);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'fin', name: 'ربح مضمون 100% من الفوركس' })).status, 400, 'content rules apply to names');
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'fin', keywords: ['x'] })).status, 400, 'core has no keywords');
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'fin' })).status, 400, 'nothing to edit');
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'nope', name: 'اسم جديد' })).status, 404);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'zzzz', name: 'اسم جديد' })).status, 404);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'fin', name: null })).status, 200, 'null resets the core name');
    assert.strictEqual((await s.call('/api/meta', { headers: sess })).body.domains.find(([c]) => c === 'fin')[1], finName0, 'original name is back');

    // 5) ترتيب
    const order0 = (await s.call('/api/meta', { headers: sess })).body.domains.map(([c]) => c);
    const pubOrder0 = (await s.call('/api/meta')).body.domains.map(([c]) => c);
    const neu = ['cam', 'fin', ...order0.filter((c) => c !== 'cam' && c !== 'fin')];
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'reorder', order: neu })).status, 200);
    assert.deepStrictEqual((await s.call('/api/meta', { headers: sess })).body.domains.map(([c]) => c), neu);
    assert.deepStrictEqual((await s.call('/api/meta')).body.domains.map(([c]) => c), pubOrder0, 'public order is the default, always');
    for (const order of [[], 'cam', ['cam', 'cam'], ['zzz'], [1]]) assert.strictEqual((await post(s, sess, '/api/domains', { action: 'reorder', order })).status, 400);

    // 6) أرشفة مجال أساسي واسترجاعه (يخفي الفيد والـmeta، ورجوع كامل)
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'archive', code: 'fin' })).status, 200);
    assert.ok(!(await s.call('/api/meta', { headers: sess })).body.domains.some(([c]) => c === 'fin'));
    assert.ok((await s.call('/api/meta')).body.domains.some(([c]) => c === 'fin'), 'public meta keeps an owner-archived domain');
    assert.ok(!(await feedCodes()).includes('aaaaaaaaaa3'));
    assert.ok((await anonIds()).includes('aaaaaaaaaa3'), 'public feed keeps an owner-archived domain');
    const man = await s.call('/api/domains', { headers: sess }); assert.strictEqual(man.body.managed.find((x) => x.code === 'fin').archived, true, 'archived stays listed for management');
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'delete', code: 'fin' })).status, 400, 'core cannot be deleted');
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'archive', code: 'zzzz' })).status, 404);

    // 7) استمرار بعد إعادة التشغيل: فيد مؤرشف + ترتيب + كتم
    assert.strictEqual((await act('mute', ch2)).status, 200);
    await s.stop();
    s = startServer(8812, dir); await s.ready();
    const sess2 = await s.login();
    const m2 = await s.call('/api/meta', { headers: sess2 });
    assert.deepStrictEqual(m2.body.domains.map(([c]) => c).slice(0, 1), ['cam']); assert.ok(!m2.body.domains.some(([c]) => c === 'fin'));
    const f2 = (await s.call('/api/feed?tab=videos', { headers: sess2 })).body.map((x) => x.id);
    assert.deepStrictEqual(f2, ['aaaaaaaaaa1'], 'archived fin + muted ch2 stay hidden after restart');
    assert.strictEqual((await post(s, sess2, '/api/domains', { action: 'restore', code: 'fin' })).status, 200);
    assert.strictEqual((await post(s, sess2, '/api/sources', { action: 'unmute', code: 'cam', channelId: ch2 })).status, 200);
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos', { headers: sess2 })).body.map((x) => x.id).sort(), ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3']);
    assert.ok(!s.logs.join('').includes(PW) && !s.logs.join('').includes(KEY), 'no secrets in logs');
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('P1 custom domain: edit name/keywords, archive, delete cleans settings (seeded state)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-p1c-'));
  const now = new Date().toISOString();
  // حالة قديمة {list} بلا settings: لازم تتقرا بالتوافق
  fs.writeFileSync(path.join(dir, 'p1_domains.json'), JSON.stringify({ list: [{ code: 'u_t1', name: 'تغليف', keywords: ['pack'], status: 'done', paused: false, createdAt: now, channels: [{ channelId: 'UCcustom0001', name: 'Pack One' }, { channelId: 'UCcustom0002', name: 'Pack Two' }], videos: [] }] }));
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [{ platform: 'youtube', id: 'bbbbbbbbbb1', title: 'Pack video', channel: 'Pack One', channelId: 'UCcustom0001', domain: 'u_t1', published: now, duration: 90, short: false, stats: {} }], news: [], videosAt: now, newsAt: now, errors: [] }));
  const s = startServer(8813, dir);
  try {
    await s.ready(); const sess = await s.login();
    const mg = await s.call('/api/domains', { headers: sess }); assert.ok(mg.body.managed.some((x) => x.code === 'u_t1' && x.sources === 2 && !x.core));
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'u_t1', name: 'مواد التغليف', keywords: ['packaging', 'box'] })).status, 200);
    const d = (await s.call('/api/domains', { headers: sess })).body.custom[0]; assert.strictEqual(d.name, 'مواد التغليف'); assert.deepStrictEqual(d.keywords, ['packaging', 'box']);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'edit', code: 'u_t1', keywords: ['1', '2', '3', '4', '5', '6'] })).status, 400);
    const src = (await s.call('/api/sources?domain=u_t1', { headers: sess })).body.sources; assert.deepStrictEqual(src.map((x) => [x.channelId, x.origin]), [['UCcustom0001', 'discovered'], ['UCcustom0002', 'discovered']]);
    assert.strictEqual((await post(s, sess, '/api/sources', { action: 'remove', code: 'u_t1', channelId: 'UCcustom0001' })).status, 200);
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos', { headers: sess })).body.filter((x) => x.domain === 'u_t1'), []);
    assert.strictEqual((await s.call('/api/domains', { headers: sess })).body.managed.find((x) => x.code === 'u_t1').removed, 1);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'archive', code: 'u_t1' })).status, 200);
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'refresh', code: 'u_t1' })).status, 409, 'archived domains are not refreshed');
    assert.strictEqual((await post(s, sess, '/api/domains', { action: 'delete', code: 'u_t1' })).status, 200);
    assert.strictEqual((await s.call('/api/sources?domain=u_t1', { headers: sess })).status, 404);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'p1_domains.json'), 'utf8'));
    assert.deepStrictEqual(saved.list, []); assert.ok(!saved.settings.u_t1, 'settings cleaned on delete');
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// Upstash مزيّف: يسمح بتبديل الفشل
function fakeUpstash(port) {
  const mem = new Map(); const st = { failGet: false, failSet: false, sets: 0 };
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      let cmd = []; try { cmd = JSON.parse(b); } catch {}
      const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (cmd[0] === 'GET') return st.failGet ? send(500, { error: 'down' }) : send(200, { result: mem.has(cmd[1]) ? mem.get(cmd[1]) : null });
      if (cmd[0] === 'SET') { if (st.failSet) return send(500, { error: 'down' }); mem.set(cmd[1], cmd[2]); st.sets++; return send(200, { result: 'OK' }); }
      send(200, { result: null });
    });
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r({ srv, mem, st })));
}

test('P1 failed save returns 503 and rolls back in memory; recovers when store is back', async () => {
  const f = await fakeUpstash(8814); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-p1f-'));
  const s = startServer(8815, dir, { UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:8814', UPSTASH_REDIS_REST_TOKEN: 'fake-token' });
  try {
    const h = await s.ready(); assert.strictEqual(h.ready, true);
    const sess = await s.login();
    const order0 = (await s.call('/api/domains', { headers: sess })).body.managed.map((x) => x.code);
    const finName0 = (await s.call('/api/domains', { headers: sess })).body.managed.find((x) => x.code === 'fin').name;
    f.st.failSet = true;
    for (const [p, b] of [['/api/domains', { action: 'archive', code: 'fin' }], ['/api/domains', { action: 'edit', code: 'fin', name: 'اسم مؤقت' }], ['/api/domains', { action: 'reorder', order: ['cam'] }], ['/api/sources', { action: 'mute', code: 'cam', channelId: camChans[0] }]]) {
      const r = await post(s, sess, p, b); assert.strictEqual(r.status, 503, JSON.stringify(b)); assert.strictEqual(r.body.persisted, false);
    }
    const m = await s.call('/api/domains', { headers: sess });
    assert.strictEqual(m.body.managed.find((x) => x.code === 'fin').archived, false, 'rolled back');
    assert.strictEqual(m.body.managed.find((x) => x.code === 'fin').name, finName0, 'rename rolled back');
    assert.deepStrictEqual(m.body.managed.map((x) => x.code), order0, 'order rolled back');
    assert.strictEqual((await s.call('/api/sources?domain=cam', { headers: sess })).body.sources.find((x) => x.channelId === camChans[0]).status, 'active');
    f.st.failSet = false;
    const ok = await post(s, sess, '/api/domains', { action: 'archive', code: 'fin' });
    assert.strictEqual(ok.status, 200); assert.strictEqual(ok.body.persisted, true);
    const stored = JSON.parse(f.mem.get('p1:domains')); assert.strictEqual(stored.settings.fin.archived, true);
  } finally { await s.stop(); f.srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Issue #5: Upstash down at boot does not crash the server; writes are 503, reads work, healthz ready:false', async () => {
  const f = await fakeUpstash(8816); f.st.failGet = true; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-p1b-'));
  const s = startServer(8817, dir, { UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:8816', UPSTASH_REDIS_REST_TOKEN: 'fake-token' });
  try {
    const h = await s.ready(); assert.strictEqual(h.ready, false);
    assert.strictEqual((await s.call('/api/meta')).status, 200);
    const sess = await s.login();
    const r = await post(s, sess, '/api/domains', { action: 'archive', code: 'fin' });
    assert.strictEqual(r.status, 503); assert.strictEqual(r.body.persisted, false);
    assert.strictEqual(f.st.sets, 0, 'nothing written to the store while state is unloaded');
    assert.ok(/writes disabled/.test(s.logs.join('')), 'boot failure is logged clearly');
    assert.ok(!s.logs.join('').includes('fake-token'));
  } finally { await s.stop(); f.srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
