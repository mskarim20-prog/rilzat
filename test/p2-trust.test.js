'use strict';
// Issue #2 الباقي: درجات الثقة في المصادر + الخمول + أوزان الترتيب القابلة للتعديل
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const D = require('../lib/domains'); const rank = require('../lib/rank');
const { startServer, tmp, chansOf, vid, KEY } = require('./harness');

const CORE = [['cam', 'الكاميرات'], ['fin', 'الاستثمار']];
const ACC = [{ platform: 'youtube', channelId: 'UCcam00001', name: 'Cam One', domain: 'cam' }, { platform: 'youtube', channelId: 'UCcam00002', name: 'Cam Two', domain: 'cam' }];
const baseOf = (c) => ACC.find((a) => a.channelId === c)?.domain;

test('setTrust: validation, normal clears, trustMap, sources() reports trust', () => {
  const st = D.normalize({});
  assert.strictEqual(D.setTrust(CORE, st, 'cam', 'UCcam00001', 'super', ACC, baseOf).error, 'trust');
  assert.strictEqual(D.setTrust(CORE, st, 'zzz', 'UCcam00001', 'high', ACC, baseOf).status, 404);
  assert.strictEqual(D.setTrust(CORE, st, 'cam', 'bad id!', 'high', ACC, baseOf).error, 'channel');
  assert.strictEqual(D.setTrust(CORE, st, 'fin', 'UCcam00001', 'high', ACC, baseOf).status, 404, 'source must belong to the domain');
  assert.ok(D.setTrust(CORE, st, 'cam', 'UCcam00001', 'high', ACC, baseOf).ok);
  assert.ok(D.setTrust(CORE, st, 'cam', 'UCcam00002', 'low', ACC, baseOf).ok);
  assert.deepStrictEqual(D.trustMap(st), { UCcam00001: 'high', UCcam00002: 'low' });
  const src = D.sources(CORE, st, 'cam', ACC, baseOf);
  assert.strictEqual(src.find((x) => x.channelId === 'UCcam00001').trust, 'high');
  assert.ok(D.setTrust(CORE, st, 'cam', 'UCcam00001', 'normal', ACC, baseOf).ok);
  assert.ok(D.setTrust(CORE, st, 'cam', 'UCcam00002', 'normal', ACC, baseOf).ok);
  assert.deepStrictEqual(D.trustMap(st), {}); assert.strictEqual(st.settings.cam.trust, undefined, 'empty map removed');
  // trust survives a muted/removed state change and vice versa
  D.setTrust(CORE, st, 'cam', 'UCcam00001', 'low', ACC, baseOf); D.setSource(CORE, st, 'cam', 'UCcam00001', 'mute', ACC, baseOf);
  assert.strictEqual(D.trustOf(st, 'cam', 'UCcam00001'), 'low'); assert.strictEqual(D.sourceStatus(st, 'cam', 'UCcam00001'), 'muted');
  // tampered stored values are ignored
  st.settings.cam.trust.UCcam00002 = '<script>'; assert.strictEqual(D.trustOf(st, 'cam', 'UCcam00002'), 'normal');
});

test('dormancy: active / dormant / unknown, never claims dormant without evidence', () => {
  const now = Date.parse('2026-12-03T10:00:00Z');
  assert.deepStrictEqual(D.dormancy(null, now), { state: 'unknown', lastPublished: null, days: null });
  assert.strictEqual(D.dormancy('garbage', now).state, 'unknown');
  assert.strictEqual(D.dormancy('2026-11-20T10:00:00Z', now).state, 'active');
  const d = D.dormancy('2026-08-01T10:00:00Z', now); assert.strictEqual(d.state, 'dormant'); assert.strictEqual(d.days, 124);
  assert.strictEqual(D.dormancy(new Date(now - 60 * 864e5).toISOString(), now).state, 'active', 'exactly 60 days is still active');
});

test('ranking: owner trust grades move items; weightsOf validates and normalises', () => {
  const now = Date.now();
  const it = (key, ch) => ({ key, title: 'security camera installation guide ' + key, domain: 'cam', kind: 'video', channelId: ch, channel: ch, duration: 600, published: new Date(now - 864e5).toISOString() });
  const items = [it('a', 'chA'), it('b', 'chB')];
  const base = rank.rankItems(items, [], { now });
  const sc = (o, k) => o.find((x) => x.key === k).score;
  const t = rank.rankItems(items, [], { now, trust: { chA: 'low', chB: 'high' } });
  assert.ok(sc(t, 'b') > sc(base, 'b') && sc(t, 'a') < sc(base, 'a'));
  assert.deepStrictEqual(t.map((x) => x.key), ['b', 'a']);
  assert.match(t.find((x) => x.key === 'b').reason, /وثّقتو/);
  // weights
  assert.strictEqual(rank.weightsOf(null), rank.RANK_W);
  assert.strictEqual(rank.weightsOf({ interest: 0, value: 0, goals: 0, cred: 0, fresh: 0 }), rank.RANK_W, 'all-zero falls back to default');
  const w = rank.weightsOf({ interest: 1, value: 1, goals: 1, cred: 1, fresh: 1 });
  for (const k of Object.keys(rank.RANK_W)) assert.ok(Math.abs(w[k] - 0.2) < 1e-9);
  const w2 = rank.weightsOf({ interest: 'x', fresh: 5 });
  assert.ok(Math.abs(Object.values(w2).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  // fresh-only weighting puts the newer item first
  const old = { ...it('old', 'chC'), published: new Date(now - 30 * 864e5).toISOString() };
  const fresh = rank.rankItems([old, it('new', 'chD')], [], { now, prefs: { weights: { interest: 0, value: 0, goals: 0, cred: 0, fresh: 1 } } });
  assert.strictEqual(fresh[0].key, 'new');
});

test('API: trust + dormancy over a real server, owner-only, persisted, public feed unchanged', async () => {
  const dir = tmp('rilzat-p2-'); const [c1, c2] = chansOf('cam');
  assert.ok(c1 && c2);
  const old = new Date(Date.now() - 200 * 864e5).toISOString();
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [vid('bbbbbbbbbb1', c1, 'cam'), vid('bbbbbbbbbb2', c2, 'cam')], news: [], channelLast: { [c1]: new Date().toISOString(), [c2]: old }, videosAt: new Date().toISOString(), errors: [] }));
  let s = startServer(8830, dir);
  try {
    await s.ready(); const sess = await s.login(); const keyH = { 'x-vote-key': KEY };
    for (const h of [{}, keyH]) assert.strictEqual((await s.post(h, '/api/sources', { action: 'trust', code: 'cam', channelId: c1, grade: 'high' })).status, 403);
    assert.strictEqual((await s.post(sess, '/api/sources', { action: 'trust', code: 'cam', channelId: c1, grade: 'mega' })).status, 400);
    const anon0 = (await s.call('/api/feed?tab=videos')).body.map((x) => [x.id, x.score]);
    let r = await s.post(sess, '/api/sources', { action: 'trust', code: 'cam', channelId: c2, grade: 'high' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.persisted, true);
    r = await s.post(sess, '/api/sources', { action: 'trust', code: 'cam', channelId: c1, grade: 'low' }); assert.strictEqual(r.status, 200);
    const list = (await s.call('/api/sources?domain=cam', { headers: sess })).body;
    const g = (c) => list.sources.find((x) => x.channelId === c);
    assert.strictEqual(g(c2).trust, 'high'); assert.strictEqual(g(c1).trust, 'low');
    assert.strictEqual(g(c2).activity.state, 'dormant'); assert.strictEqual(g(c1).activity.state, 'active');
    assert.strictEqual(list.dormantDays, 60);
    const own = (await s.call('/api/feed?tab=videos', { headers: sess })).body;
    assert.strictEqual(own[0].id, 'bbbbbbbbbb2', 'trusted source ranks first for the owner');
    assert.deepStrictEqual((await s.call('/api/feed?tab=videos')).body.map((x) => [x.id, x.score]), anon0, 'public feed unchanged by owner trust');
    // weights
    assert.strictEqual((await s.post(sess, '/api/prefs', { weights: { fresh: 2 } })).status, 400);
    assert.strictEqual((await s.post(sess, '/api/prefs', { weights: { fresh: 'x' } })).status, 400);
    assert.strictEqual((await s.post(keyH, '/api/prefs', { weights: { fresh: 1 } })).status, 403);
    r = await s.post(sess, '/api/prefs', { weights: { interest: 0.1, value: 0.1, goals: 0.1, cred: 0.6, fresh: 0.1 } }); assert.strictEqual(r.status, 200);
    let ins = (await s.call('/api/insights', { headers: sess })).body; assert.strictEqual(ins.weights.rankingCustom, true); assert.ok(Math.abs(ins.weights.ranking.cred - 0.6) < 1e-9);
    await s.stop(); s = startServer(8830, dir); await s.ready(); const sess2 = await s.login();
    assert.strictEqual((await s.call('/api/sources?domain=cam', { headers: sess2 })).body.sources.find((x) => x.channelId === c2).trust, 'high', 'trust persists across restart');
    ins = (await s.call('/api/insights', { headers: sess2 })).body; assert.strictEqual(ins.weights.rankingCustom, true);
    assert.strictEqual((await s.post(sess2, '/api/prefs', { weights: null })).status, 200);
    ins = (await s.call('/api/insights', { headers: sess2 })).body; assert.strictEqual(ins.weights.rankingCustom, false);
  } finally { await s.stop(); }
});

test('UI: trust buttons, dormancy badge and weight controls exist and escape names', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  for (const s of ["data-act=\"src-trust\"", "case 'src-trust'", "case 'wt'", "case 'wt-reset'", 'خامل', 'aria-label="درجة الثقة في ${n}"']) assert.ok(app.includes(s), s);
  assert.ok(/const n = esc\(x\.name\)/.test(app), 'source names escaped');
});
