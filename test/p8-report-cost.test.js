'use strict';
// التقرير الأسبوعي (F-11) + لوحة التكلفة وسقف الصرف (F-22)
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const R = require('../lib/report');

const NOW = Date.parse('2026-12-03T10:00:00Z'); const D = 864e5;
function fixture() {
  const votes = [], sig = []; let n = 0;
  const v = (days, vote, domain, reason) => votes.push({ key: 'k' + n++, vote, ts: NOW - days * D, domain, ...(reason ? { reason } : {}) });
  const s = (days, type, domain, ms, channel) => sig.push({ key: 'k' + n++, type, ts: NOW - days * D, domain, ms, channel, channelName: channel && channel.toUpperCase() });
  for (let i = 0; i < 5; i++) v(1 + i * 0.5, 'like', 'cam');
  for (let i = 0; i < 4; i++) v(2, 'dislike', 'crypto', 'shallow');
  v(6.9, 'dislike', 'cam', 'dup');
  v(8, 'like', 'cam'); v(10, 'like', 'biz'); v(13.9, 'dislike', 'biz', 'topic'); // الأسبوع لي فات
  v(15, 'like', 'cam'); // برّا الأسبوعين
  s(1, 'watch', 'cam', 120000, 'uc1'); s(1, 'complete', 'cam', 300000, 'uc1'); s(2, 'skip', 'crypto', 5000, 'uc2'); s(3, 'idea', 'cam', 0, 'uc1'); s(3, 'save', 'biz', 0, 'uc3'); s(4, 'applicable', 'cam', 0, 'uc1');
  s(9, 'save', 'cam', 0, 'uc1'); s(9, 'watch', 'cam', 60000, 'uc1');
  s(-1, 'save', 'cam', 0, 'uc1'); // فالمستقبل: ما يتحسبش
  return { votes, sig };
}

test('weekly report numbers equal an independent raw count', () => {
  const { votes, sig } = fixture();
  const r = R.weekly(votes, sig, { domainNames: { cam: 'الكاميرات' } }, NOW);
  const a = NOW - 7 * D, b = NOW, pa = a - 7 * D;
  const raw = (arr, f, lo, hi) => arr.filter((x) => x.ts >= lo && x.ts < hi && f(x)).length;
  assert.strictEqual(r.week.likes, raw(votes, (x) => x.vote === 'like', a, b));
  assert.strictEqual(r.week.dislikes, raw(votes, (x) => x.vote === 'dislike', a, b));
  assert.strictEqual(r.previous.likes, raw(votes, (x) => x.vote === 'like', pa, a));
  assert.strictEqual(r.previous.dislikes, raw(votes, (x) => x.vote === 'dislike', pa, a));
  assert.strictEqual(r.week.useful, raw(sig, (x) => ['idea', 'applicable', 'save'].includes(x.type), a, b));
  assert.strictEqual(r.previous.useful, raw(sig, (x) => ['idea', 'applicable', 'save'].includes(x.type), pa, a));
  assert.strictEqual(r.week.watchMinutes, Math.round(sig.filter((x) => x.ts >= a && x.ts < b && ['watch', 'complete', 'rewatch', 'skip'].includes(x.type)).reduce((t, x) => t + x.ms, 0) / 6e4));
  assert.strictEqual(r.week.reasons.shallow, 4); assert.strictEqual(r.week.reasons.dup, 1);
  assert.strictEqual(r.week.completionRate, +(1 / 3).toFixed(2));
  assert.strictEqual(r.change.likes, Math.round(((5 - 2) / 2) * 100));
  assert.strictEqual(r.topDomains[0].domain, 'cam'); assert.strictEqual(r.topDomains[0].name, 'الكاميرات');
  assert.strictEqual(r.topChannels[0].channel, 'uc1'); assert.strictEqual(r.topChannels[0].useful, 3);
  // سبب الرفض الأكثر يطلع اقتراح بالعربية؛ الاقتراحات مرتبة حسب القيمة ثم التكلفة
  assert.ok(r.suggestions.some((x) => x.text.includes('المعلومات سطحية')));
  for (let i = 1; i < r.suggestions.length; i++) assert.ok(r.suggestions[i - 1].value >= r.suggestions[i].value, 'sorted by value');
  assert.ok(r.suggestions.some((x) => x.needsApproval), 'paid items flagged, never auto-enabled');
  assert.ok(r.unused.some((x) => x.id === 'social') && r.unused.some((x) => x.id === 'backup'));
  assert.ok(!r.unused.some((x) => x.id === 'save'));
});

test('empty data: zeros, no fake numbers, no crash', () => {
  const r = R.weekly([], [], {}, NOW);
  assert.strictEqual(r.week.actions, 0); assert.strictEqual(r.week.completionRate, null); assert.strictEqual(r.change.likes, 0);
  assert.ok(r.suggestions.some((x) => /ما كاش أفعال/.test(x.text)));
});

test('budget cap: 20 concurrent paid reservations never exceed the cap (local and Redis paths)', async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  const kv = require('../lib/kv'); const B = require('../lib/budget');
  B._setCfg({ monthlyCapUsd: 0.01, allowFreeCalls: true }); B._resetLocal();
  let res = await Promise.allSettled(Array.from({ length: 20 }, () => B.reserve(0.001, 'gemini')));
  assert.strictEqual(res.filter((x) => x.status === 'fulfilled').length, 10);
  let st = await B.status(); assert.ok(st.spentUsd <= 0.01 + 1e-9); assert.strictEqual(st.byService.gemini, st.spentUsd);
  await assert.rejects(B.reserve(0.001), (e) => e.code === 'BUDGET', 'next call after cap is refused');
  // مسار Redis: INCRBY ذرّي بتأخيرات عشوائية
  const mem = {}; const orig = { enabled: kv.enabled, cmd: kv.cmd };
  kv.enabled = true;
  kv.cmd = async (a) => { await new Promise((r) => setTimeout(r, Math.random() * 15)); const [op, k, x] = a;
    if (op === 'INCRBY') return (mem[k] = (mem[k] || 0) + x); if (op === 'DECRBY') return (mem[k] = (mem[k] || 0) - x);
    if (op === 'GET') return mem[k] == null ? null : String(mem[k]); if (op === 'HINCRBY') { mem[k] = mem[k] || {}; mem[k][x] = (mem[k][x] || 0) + a[3]; return mem[k][x]; }
    if (op === 'HGETALL') return Object.entries(mem[k] || {}).flat().map(String); return 1; };
  try {
    res = await Promise.allSettled(Array.from({ length: 20 }, () => B.reserve(0.001, 'gemini')));
    const ok = res.filter((x) => x.status === 'fulfilled').length;
    await new Promise((r) => setTimeout(r, 40));
    st = await B.status();
    assert.ok(ok <= 10, 'at most cap/price calls succeed'); assert.ok(st.spentUsd <= 0.01 + 1e-9, 'counter never above cap after settle');
    assert.strictEqual(Math.round(st.spentUsd * 1e6), ok * 1000, 'counter equals accepted calls');
  } finally { kv.enabled = orig.enabled; kv.cmd = orig.cmd; B._setCfg(null); B._resetLocal(); }
});

test('API: report and cost are owner-only, numbers match posted votes, services list has no prices invented', async () => {
  const { startServer, tmp, chansOf, vid, KEY } = require('./harness');
  const dir = tmp('rilzat-p8-'); const [c1] = chansOf('cam');
  fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [vid('ddddddddddd', c1, 'cam'), vid('eeeeeeeeeee', c1, 'cam')], news: [] }));
  const s = startServer(8836, dir);
  try {
    await s.ready(); const sess = await s.login();
    for (const h of [{}, { 'x-vote-key': KEY }]) for (const p of ['/api/report', '/api/cost']) assert.strictEqual((await s.call(p, { headers: h })).status, 403, p);
    await s.post(sess, '/api/feedback', { vote: 'like', key: 'youtube:ddddddddddd' });
    await s.post(sess, '/api/feedback', { vote: 'dislike', key: 'youtube:eeeeeeeeeee', reason: 'shallow' });
    await s.post(sess, '/api/signal', { type: 'save', key: 'youtube:ddddddddddd' });
    const r = await s.call('/api/report', { headers: sess });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.week.likes, 1); assert.strictEqual(r.body.week.dislikes, 1); assert.strictEqual(r.body.week.signals.save, 1); assert.strictEqual(r.body.week.reasons.shallow, 1);
    const c = await s.call('/api/cost', { headers: sess });
    assert.strictEqual(c.status, 200); assert.strictEqual(c.body.budget.capUsd, 0); assert.strictEqual(c.body.budget.freeOnly, true);
    assert.ok(c.body.services.length >= 8);
    for (const x of c.body.services) { assert.ok(['used', 'off'].includes(x.status)); assert.ok(!/\$\s*\d|\d\s*\$/.test(x.plan + x.note), 'no invented prices: ' + x.id); }
  } finally { await s.stop(); }
});

test('UI: report and cost sheets wired in settings', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  for (const t of ['جودة لي تتفرج فيه', "case 'report': openReport()", "case 'cost': openCost()", 'data-act="report"', 'data-act="cost"', "api('/api/report')", "api('/api/cost')"]) assert.ok(app.includes(t), t);
});
