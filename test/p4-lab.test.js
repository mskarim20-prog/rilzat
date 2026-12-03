'use strict';
// المختبر المالي ومختبر القرار ولوحة التطور (SPEC F-13، F-21): حساب بالكود، يطابق الحساب اليدوي 100%
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const F = require('../lib/finance');
const { startServer, tmp, KEY } = require('./harness');

test('project: break-even, payback, scenarios match hand calculation', () => {
  // يدويا: هامش = 5000−3000 = 2000؛ ربح = 100×2000 − 100000 = 100000؛ تعادل = 100000/2000 = 50؛ استرداد = 1000000/100000 = 10
  const r = F.project({ capital: 1000000, fixed: 100000, price: 5000, unitCost: 3000, units: 100 });
  assert.ok(r.ok);
  assert.deepStrictEqual(r.scenarios.base, { units: 100, revenue: 500000, margin: 2000, marginPct: 40, monthlyProfit: 100000, breakEvenUnits: 50, breakEvenRevenue: 250000, paybackMonths: 10, safetyPct: 50 });
  // مبيعات −50%: 50×2000 − 100000 = 0 ⇒ ما يسترجعش
  assert.strictEqual(r.scenarios.salesDown50.monthlyProfit, 0); assert.strictEqual(r.scenarios.salesDown50.paybackMonths, null);
  // تكاليف +30%: تكلفة الوحدة 3900، ثابت 130000 ⇒ هامش 1100، ربح 110000−130000 = −20000، تعادل ceil(130000/1100)=119
  assert.strictEqual(r.scenarios.costsUp30.margin, 1100); assert.strictEqual(r.scenarios.costsUp30.monthlyProfit, -20000); assert.strictEqual(r.scenarios.costsUp30.breakEvenUnits, 119);
  // الأسوأ: 50×1100 − 130000 = −75000
  assert.strictEqual(r.scenarios.worst.monthlyProfit, -75000);
  assert.ok(r.warnings.some((w) => /أسوأ/.test(w)));
  assert.match(r.note, /ماشي نصيحة مالية/); assert.match(r.note, /ربا/);
});

test('project: impossible margins, validation, no interest anywhere', () => {
  const r = F.project({ capital: 10, fixed: 10, price: 100, unitCost: 120, units: 5 });
  assert.strictEqual(r.scenarios.base.breakEvenUnits, null); assert.ok(r.warnings.some((w) => /تخسر/.test(w)));
  assert.deepStrictEqual(F.project({ capital: -1, fixed: 'x', price: 1, unitCost: 1, units: Infinity }).fields.sort(), ['capital', 'fixed', 'units']);
  assert.strictEqual(F.project(null).ok, false);
  assert.deepStrictEqual(F.project({ capital: 1, fixed: 1, price: 0, unitCost: 1, units: 1 }).fields, ['price'], 'price must be > 0');
  assert.deepStrictEqual(F.project({ capital: 1e13, fixed: 1, price: 1, unitCost: -5, units: 2e9 }).fields.sort(), ['capital', 'unitCost', 'units'], 'caps and negatives');
  assert.strictEqual(F.compare({ criteria: [{ name: 'x', weight: -1 }], options: [{ name: 'a', scores: [1] }, { name: 'b', scores: [1] }] }).ok, false, 'negative weight');
  assert.strictEqual(F.compare({ criteria: [{ name: 'x', weight: 1 }], options: [{ name: 'a', scores: [-1] }, { name: 'b', scores: [1] }] }).ok, false, 'negative score');
  assert.ok(F.project({ capital: '1000', fixed: '0', price: '10', unitCost: '5', units: '10' }).ok, 'numeric strings accepted');
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib/finance.js'), 'utf8');
  assert.ok(!/interest\s*rate|apr\b|فائدة\s*سنوية/i.test(src.replace(/\/\/.*$/gm, '')), 'no interest computation');
});

test('compare: weighted ranking, sensitivity, validation', () => {
  // يدويا: B = (5×6+3×9)/(8×10) = 71.25؛ A = (5×8+3×4)/80 = 65
  const r = F.compare({ criteria: [{ name: 'ربح', weight: 5 }, { name: 'مخاطرة', weight: 3 }], options: [{ name: 'A', scores: [8, 4] }, { name: 'B', scores: [6, 9] }] });
  assert.deepStrictEqual(r.ranked, [{ name: 'B', score: 71.25 }, { name: 'A', score: 65 }]);
  assert.strictEqual(r.gap, 6.25); assert.strictEqual(r.robust, false); assert.deepStrictEqual(r.flips, [{ without: 'مخاطرة', winner: 'A' }]);
  const robust = F.compare({ criteria: [{ name: 'x', weight: 1 }, { name: 'y', weight: 1 }], options: [{ name: 'A', scores: [9, 9] }, { name: 'B', scores: [1, 1] }] });
  assert.strictEqual(robust.robust, true);
  const nine = Array.from({ length: 9 }, (_, i) => ({ name: 'o' + i, scores: Array(10).fill(i) }));
  assert.strictEqual(F.compare({ criteria: Array.from({ length: 10 }, (_, i) => ({ name: 'c' + i, weight: 1 })), options: nine }).ranked[0].name, 'o8', '9 options × 10 criteria');
  for (const bad of [{}, { criteria: [], options: [] }, { criteria: [{ name: 'x', weight: 11 }], options: [{ name: 'a', scores: [1] }, { name: 'b', scores: [1] }] },
    { criteria: [{ name: 'x', weight: 0 }], options: [{ name: 'a', scores: [1] }, { name: 'b', scores: [1] }] },
    { criteria: [{ name: 'x', weight: 1 }], options: [{ name: 'a', scores: [1, 2] }, { name: 'b', scores: [1] }] },
    { criteria: [{ name: 'x', weight: 1 }], options: [{ name: 'a', scores: [12] }, { name: 'b', scores: [1] }] }]) assert.strictEqual(F.compare(bad).ok, false, JSON.stringify(bad));
  const x = F.compare({ criteria: [{ name: '<b>x</b>', weight: 1 }], options: [{ name: '<img onerror=1>', scores: [1] }, { name: 'b', scores: [2] }] });
  assert.ok(!JSON.stringify(x).includes('<'), 'names sanitised');
});

test('progress: counts only recorded actions by week', () => {
  const now = Date.parse('2026-12-03T10:00:00Z'); const d = (days) => now - days * 864e5;
  const p = F.progress([{ vote: 'like', ts: d(1) }, { vote: 'dislike', ts: d(20) }, { vote: 'like', ts: d(100) }], [{ type: 'idea', ts: d(2), domain: 'cam' }, { type: 'save', ts: d(3), domain: 'cam' }, { type: 'applicable', ts: d(10), domain: 'biz' }, { type: 'watch', ts: d(1) }], now);
  assert.strictEqual(p.weeks.length, 8);
  assert.deepStrictEqual(p.totals, { ideas: 1, applicable: 1, saves: 1, completes: 0, likes: 1, dislikes: 1 }, 'old (100d) like excluded');
  assert.deepStrictEqual(p.topDomains30d, [['cam', 2], ['biz', 1]]);
  assert.strictEqual(p.weeks[7].like, 1); assert.match(p.note, /الوقت الموفّر/);
});

test('API /api/lab + /api/progress: owner only, nothing stored, rate-limited input size', async () => {
  const dir = tmp('rilzat-p4-'); fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [], news: [] }));
  const s = startServer(8832, dir);
  try {
    await s.ready(); const sess = await s.login();
    const body = { kind: 'project', capital: 1000000, fixed: 100000, price: 5000, unitCost: 3000, units: 100 };
    for (const h of [{}, { 'x-vote-key': KEY }]) { assert.strictEqual((await s.post(h, '/api/lab', body)).status, 403); assert.strictEqual((await s.call('/api/progress', { headers: h })).status, 403); }
    const before = fs.readdirSync(dir).sort();
    const r = await s.post(sess, '/api/lab', body); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.scenarios.base.paybackMonths, 10);
    assert.strictEqual((await s.post(sess, '/api/lab', { kind: 'project', capital: 'abc' })).status, 400);
    assert.strictEqual((await s.post(sess, '/api/lab', { kind: 'loan' })).status, 400);
    assert.strictEqual((await s.post(sess, '/api/lab', { kind: 'compare', criteria: [{ name: 'a', weight: 1 }], options: [{ name: 'x', scores: [1] }, { name: 'y', scores: [3] }] })).body.ranked[0].name, 'y');
    assert.strictEqual((await s.post(sess, '/api/lab', { kind: 'project', pad: 'x'.repeat(9000) })).status, 413);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), before, 'lab writes nothing');
    assert.ok(!s.logs.join('').includes('1000000'), 'inputs not logged');
    const p = await s.call('/api/progress', { headers: sess }); assert.strictEqual(p.status, 200); assert.strictEqual(p.body.weeks.length, 8);
  } finally { await s.stop(); }
});

test('UI: lab sheet present, disclaimers shown, inputs escaped', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  for (const t of ["case 'lab'", "case 'lab-run'", "case 'lab-run-cmp'", 'ماشي نصيحة مالية', 'ما فيه حتى فائدة (ربا)', 'aria-live="polite"']) assert.ok(app.includes(t), t);
  assert.ok(app.includes('${esc(x.name)}') && app.includes('${esc(o)}'));
});
