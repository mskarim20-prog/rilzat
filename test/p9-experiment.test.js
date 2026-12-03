'use strict';
// التجارب (F-28): مقارنة النتيجة بالتوقع وشرط الإيقاف محسوبة بالكود، بلا تخزين
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const F = require('../lib/finance');
const base = { target: 100, budget: 1000, spent: 400, days: 30, elapsed: 15 };

test('experiment verdicts match hand calculation', () => {
  let r = F.experiment({ ...base, actual: 60 }); assert.strictEqual(r.verdict, 'continue'); assert.strictEqual(r.achievedPct, 60); assert.strictEqual(r.expectedPct, 50); assert.strictEqual(r.gapPct, 10); assert.strictEqual(r.budgetPct, 40); assert.strictEqual(r.remainingBudget, 600);
  r = F.experiment({ ...base, actual: 40 }); assert.strictEqual(r.verdict, 'watch', '40% < 50% expected but ≥ 25% stop line');
  r = F.experiment({ ...base, actual: 20 }); assert.strictEqual(r.verdict, 'stop'); assert.strictEqual(r.reasons.length, 1);
  r = F.experiment({ ...base, actual: 20, stopBelowPct: 30 }); assert.strictEqual(r.verdict, 'watch', 'custom stop line 30% of 50% = 15%');
  r = F.experiment({ ...base, actual: 80, spent: 1200 }); assert.strictEqual(r.verdict, 'stop', 'over budget'); assert.match(r.reasons[0], /الميزانية/);
  r = F.experiment({ ...base, actual: 5, elapsed: 10 }); assert.strictEqual(r.verdict, 'watch', 'before half time no stop on result');
  assert.strictEqual(F.experiment({ ...base, actual: 110, elapsed: 30 }).verdict, 'success');
  assert.strictEqual(F.experiment({ ...base, actual: 90, elapsed: 30 }).verdict, 'fail');
  // الأقل أحسن (تكلفة الطلب): الهدف 500، الحالي 400 ⇒ 125%
  r = F.experiment({ target: 500, actual: 400, higherIsBetter: false, budget: 0, spent: 0, days: 10, elapsed: 5 }); assert.strictEqual(r.verdict, 'continue'); assert.strictEqual(r.achievedPct, 125); assert.strictEqual(r.expectedPct, 100);
  r = F.experiment({ target: 500, actual: 1200, higherIsBetter: false, budget: 0, spent: 0, days: 10, elapsed: 6 }); assert.strictEqual(r.verdict, 'stop');
});

test('experiment input validation', () => {
  for (const bad of [{ target: 0 }, { actual: -1 }, { days: 0 }, { elapsed: 31 }, { spent: 'x' }, { stopBelowPct: 150 }, { budget: 1e13 }]) {
    const r = F.experiment({ ...base, actual: 10, ...bad }); assert.strictEqual(r.ok, false, JSON.stringify(bad));
  }
  const r = F.experiment({ ...base, actual: 10, name: '<b>x</b>\u0007' }); assert.strictEqual(r.name, 'bx/b');
});

test('lab endpoint accepts experiment; UI tab wired', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8'); assert.ok(src.includes("b.kind === 'experiment' ? FIN.experiment(b)"));
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  for (const t of ["['experiment', 'تجربة']", "case 'ex-run': exRun()", "kind: 'experiment'", 'id="ex-out" aria-live="polite"']) assert.ok(app.includes(t), t);
});
