'use strict';
// أداء الفيد الدافئ (SPEC §3: p95 < 300ms) + أن التحسينات (الحفظ المؤقت) ما غيّرتش النتائج
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const rules = require('../lib/rules'); const F = require('../lib/features');
const { startServer, tmp, KEY, ROOT } = require('./harness');

test('rules.politicalHit memo returns exactly the uncached result (hits, misses, null, per-compiled isolation, long text)', () => {
  const C = rules.load(require('../config/blocklist.json'));
  const C2 = rules.load({ ...require('../config/blocklist.json'), politics: { phrases: ['مصطلح اختبار فريد'], regex: [] } });
  const texts = ['نتائج الانتخابات الرئاسية والبرلمان الجديد', 'How to import CCTV cameras from China — step by step', 'مصطلح اختبار فريد في العنوان', '', null, undefined, 'x'.repeat(5000) + ' الانتخابات', 'Israel strikes Gaza again'];
  for (const t of texts) for (const c of [C, C2]) {
    const want = rules._politicalHitRaw(String(t || '').slice(0, 4000), c);
    assert.deepStrictEqual(rules.politicalHit(t, c), want, 'first call ' + String(t).slice(0, 30));
    assert.deepStrictEqual(rules.politicalHit(t, c), want, 'cached call ' + String(t).slice(0, 30));
  }
  assert.strictEqual(rules.politicalHit('مصطلح اختبار فريد في العنوان', C), rules.politicalHit('مصطلح اختبار فريد في العنوان', C) && rules.politicalHit('مصطلح اختبار فريد في العنوان', C), 'stable');
  assert.ok(rules.politicalHit('مصطلح اختبار فريد في العنوان', C2), 'new rules see the new phrase');
  assert.strictEqual(rules.politicalHit('مصطلح اختبار فريد في العنوان', C), rules._politicalHitRaw('مصطلح اختبار فريد في العنوان', C), 'old rules object unaffected by the other compiled cache');
  assert.strictEqual(rules.politicalHit('anything', null), null);
});

test('jaccard with cached sets equals the plain definition', () => {
  const plain = (a, b) => { if (!a.length || !b.length) return 0; const B = new Set(b); let i = 0; for (const x of a) if (B.has(x)) i++; return i / (a.length + b.length - i); };
  const A = F.tokens('How to import CCTV cameras from China step by step guide'); const B = F.tokens('Import cameras from China: a step by step guide for beginners'); const E = [];
  for (const [x, y] of [[A, B], [B, A], [A, A], [A, E], [E, B], [E, E], [A, ['zzz']]]) assert.strictEqual(F.jaccard(x, y), plain(x, y));
  B.push('extra'); // مصفوفة تبدلت بعد الحفظ؟ ما نبدلوهاش في الكود، لكن نتأكد أن مصفوفة جديدة تعطي نتيجة صحيحة
  const B2 = [...B]; assert.strictEqual(F.jaccard(A, B2), plain(A, B2));
});

test('warm /api/feed p95 < 300ms on the real 129-video cache (SPEC §3), cold start measured separately', { skip: !fs.existsSync(path.join(ROOT, 'data/cache.json')) && 'data/cache.json is gitignored (runtime cache); absent on a clean checkout' }, async () => {
  const dir = tmp('rilzat-p17-'); fs.copyFileSync(path.join(ROOT, 'data/cache.json'), path.join(dir, 'cache.json'));
  const s = startServer(8881, dir);
  try {
    const t0 = Date.now(); await s.ready(); const cold = Date.now() - t0;
    const first = await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': KEY } }); assert.strictEqual(first.status, 200); assert.ok(first.body.length > 50, 'real cache served: ' + first.body.length);
    const ts = [];
    for (let i = 0; i < 40; i++) { const t = process.hrtime.bigint(); const r = await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': KEY } }); ts.push(Number(process.hrtime.bigint() - t) / 1e6); assert.strictEqual(r.status, 200); }
    ts.sort((a, b) => a - b); const p95 = ts[Math.floor(ts.length * 0.95) - 1];
    console.log(`# warm feed p50=${ts[20].toFixed(1)}ms p95=${p95.toFixed(1)}ms; server ready (cold) in ${cold}ms`);
    assert.ok(p95 < 300, 'p95 ' + p95.toFixed(1) + 'ms');
    const again = await s.call('/api/feed?tab=videos', { headers: { 'x-vote-key': KEY } });
    assert.deepStrictEqual(again.body.map((x) => x.key), first.body.map((x) => x.key), 'same order warm vs first call');
  } finally { await s.stop(); }
});
