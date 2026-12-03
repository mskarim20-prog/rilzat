'use strict';
// المختبر المالي ومختبر القرار (F-13، SPEC المرحلة 3) — حساب بالكود فقط، بلا LLM، بلا تخزين.
// حسابات تقديرية للمساعدة على التفكير، ماشي نصيحة مالية ولا وعد بربح. بلا فوائد/ربا (ما كاين حتى حساب فائدة).
const MAX = 1e12;
const num = (v, { min = 0, max = MAX, int = false } = {}) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) return null;
  return int ? Math.round(n) : n;
};
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

// مشروع واحد: رأس المال، تكاليف ثابتة شهرية، سعر البيع وتكلفة الوحدة، عدد الوحدات شهريا (كلها بالدينار)
function project(input) {
  const i = input || {};
  // كل القيم أرقام محدودة ≥ 0؛ سعر البيع لازم > 0؛ الوحدات حتى مليار
  const f = { capital: num(i.capital), fixed: num(i.fixed), price: num(i.price, { min: 0.01 }), unitCost: num(i.unitCost), units: num(i.units, { max: 1e9 }) };
  const bad = Object.entries(f).filter(([, v]) => v == null).map(([k]) => k);
  if (bad.length) return { ok: false, error: 'input', fields: bad };
  const calc = (salesF, costF) => {
    const units = f.units * salesF; const unitCost = f.unitCost * costF; const fixed = f.fixed * costF;
    const margin = f.price - unitCost; // هامش المساهمة للوحدة
    const revenue = units * f.price; const profit = units * margin - fixed;
    const breakEvenUnits = margin > 0 ? Math.ceil(fixed / margin) : null; // null = مستحيل بهاذ السعر
    const paybackMonths = profit > 0 ? f.capital / profit : null; // null = ما يسترجعش
    return { units: r2(units), revenue: r2(revenue), margin: r2(margin), marginPct: f.price > 0 ? r2((margin / f.price) * 100) : null, monthlyProfit: r2(profit), breakEvenUnits, breakEvenRevenue: breakEvenUnits == null ? null : r2(breakEvenUnits * f.price), paybackMonths: paybackMonths == null ? null : r2(paybackMonths), safetyPct: breakEvenUnits != null && units > 0 ? r2(((units - breakEvenUnits) / units) * 100) : null };
  };
  const scenarios = {
    base: calc(1, 1),
    salesDown50: calc(0.5, 1),
    costsUp30: calc(1, 1.3),
    worst: calc(0.5, 1.3),
  };
  const warnings = [];
  if (scenarios.base.margin <= 0) warnings.push('سعر البيع أقل من تكلفة الوحدة أو يساويها: كل وحدة تخسر');
  if (scenarios.base.monthlyProfit <= 0) warnings.push('بالأرقام هاذي المشروع ما يغطّيش تكاليفو الشهرية');
  if (scenarios.worst.monthlyProfit <= 0 && scenarios.base.monthlyProfit > 0) warnings.push('في أسوأ سيناريو (مبيعات −50% وتكاليف +30%) يخسر: لازم احتياطي');
  if (scenarios.base.paybackMonths != null && scenarios.base.paybackMonths > 36) warnings.push('استرجاع رأس المال يفوت 3 سنين');
  return { ok: true, input: f, scenarios, warnings, note: 'حساب تقديري من أرقامك أنت، ماشي نصيحة مالية ولا وعد بربح. ما فيه حتى فائدة (ربا).' };
}

// مقارنة خيارات: حتى 9 خيارات × 10 معايير، وزن كل معيار 0..10، نقطة كل خيار 0..10 (أعلى = أحسن)
function compare(input) {
  const i = input || {};
  const opts = Array.isArray(i.options) ? i.options : null; const crit = Array.isArray(i.criteria) ? i.criteria : null;
  if (!opts || !crit || opts.length < 2 || opts.length > 9 || crit.length < 1 || crit.length > 10) return { ok: false, error: 'size' };
  const clean = (t) => (typeof t === 'string' ? t.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '');
  const C = []; for (const c of crit) { const name = clean(c && c.name); const w = num(c && c.weight, { max: 10 }); if (!name || w == null) return { ok: false, error: 'criteria' }; C.push({ name, weight: w }); }
  const wsum = C.reduce((a, c) => a + c.weight, 0); if (!(wsum > 0)) return { ok: false, error: 'weights' };
  const O = []; for (const o of opts) {
    const name = clean(o && o.name); const sc = o && Array.isArray(o.scores) ? o.scores : null;
    if (!name || !sc || sc.length !== C.length) return { ok: false, error: 'options' };
    const s = sc.map((x) => num(x, { max: 10 })); if (s.some((x) => x == null)) return { ok: false, error: 'scores' };
    O.push({ name, scores: s });
  }
  const total = (o, cs) => { const ws = cs.reduce((a, c) => a + c.weight, 0); return ws > 0 ? (cs.reduce((a, c, k) => a + c.weight * o.scores[C.indexOf(c)], 0) / (ws * 10)) * 100 : 0; };
  const ranked = O.map((o) => ({ name: o.name, score: r2(total(o, C)) })).sort((a, b) => b.score - a.score);
  // الحساسية: إذا نحّينا معيار واحد، واش يتبدل الأول؟
  const winner = ranked[0].name; const flips = [];
  for (const c of C) {
    if (c.weight === 0) continue;
    const rest = C.filter((x) => x !== c); if (!rest.some((x) => x.weight > 0)) continue;
    const top = O.map((o) => ({ name: o.name, s: total(o, rest) })).sort((a, b) => b.s - a.s)[0].name;
    if (top !== winner) flips.push({ without: c.name, winner: top });
  }
  const gap = ranked.length > 1 ? r2(ranked[0].score - ranked[1].score) : null;
  return { ok: true, ranked, gap, robust: flips.length === 0, flips, note: gap != null && gap < 5 ? 'الفرق بين الأول والثاني صغير (أقل من 5 نقاط): القرار يحتاج معلومات أكثر' : 'النتيجة تعكس الأوزان والنقاط لي دخلتها أنت، القرار ليك.' };
}

module.exports = { project, compare, num };

// لوحة التطور (F-21): أرقام من أفعال مسجلة فقط (تصويتات وإشارات)، بلا درجات وهمية ولا «وقت موفّر»
function progress(votes, signals, now = Date.now(), weeks = 8) {
  const W = 7 * 864e5; const start = now - weeks * W;
  const rows = Array.from({ length: weeks }, (_, k) => ({ weekStart: new Date(start + k * W).toISOString().slice(0, 10), like: 0, dislike: 0, idea: 0, applicable: 0, save: 0, complete: 0, more: 0 }));
  const put = (ts, type) => { const k = Math.floor((ts - start) / W); if (k >= 0 && k < weeks && rows[k][type] != null) rows[k][type]++; };
  for (const v of votes || []) if (v && typeof v.ts === 'number') put(v.ts, v.vote);
  for (const s of signals || []) if (s && typeof s.ts === 'number') put(s.ts, s.type);
  const dom = {}; for (const s of signals || []) if (s && (s.type === 'idea' || s.type === 'applicable' || s.type === 'save') && s.ts >= now - 30 * 864e5 && s.domain) dom[s.domain] = (dom[s.domain] || 0) + 1;
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  return { weeks: rows, totals: { ideas: sum('idea'), applicable: sum('applicable'), saves: sum('save'), completes: sum('complete'), likes: sum('like'), dislikes: sum('dislike') }, topDomains30d: Object.entries(dom).sort((a, b) => b[1] - a[1]).slice(0, 5), note: 'أرقام من أفعالك المسجلة برك. «الوقت الموفّر» والأرباح ما تتقاسش موضوعيا، ما نعرضوهمش.' };
}
module.exports.progress = progress;

// التجارب (F-28): مقارنة النتيجة بالتوقع وشرط الإيقاف — حساب برك، ما يتخزن والو (التخزين قرار المالك)
// المدخل: target (المؤشر المتوقع)، actual (المحقق حتى دركا)، higherIsBetter، budget/spent (دج)، days/elapsed، stopBelowPct (% من الهدف عند نص المدة)
function experiment(input) {
  const i = input || {}; const clean = (s, m) => String(s == null ? '' : s).replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, m);
  const f = { target: num(i.target, { min: 0.0001 }), actual: num(i.actual), budget: num(i.budget), spent: num(i.spent), days: num(i.days, { min: 1, max: 3650, int: true }), elapsed: num(i.elapsed, { max: 3650, int: true }), stopBelowPct: num(i.stopBelowPct == null || i.stopBelowPct === '' ? 50 : i.stopBelowPct, { max: 100 }) };
  const bad = Object.entries(f).filter(([, v]) => v == null).map(([k]) => k);
  if (bad.length) return { ok: false, error: 'input', fields: bad };
  if (f.elapsed > f.days) return { ok: false, error: 'input', fields: ['elapsed'] };
  const higher = i.higherIsBetter !== false;
  const timePct = f.elapsed / f.days;
  const achievedPct = higher ? f.actual / f.target : (f.actual === 0 ? Infinity : f.target / f.actual);
  const expectedNow = higher ? timePct : 1; // مؤشر تراكمي: توقع خطّي (نص المدة ⇒ نص الهدف)؛ «الأقل أحسن» (نسبة كيما تكلفة الطلب): نقارنو بالهدف مباشرة
  const onTrack = achievedPct >= expectedNow;
  const budgetPct = f.budget > 0 ? f.spent / f.budget : (f.spent > 0 ? Infinity : 0);
  const reasons = [];
  if (budgetPct > 1) reasons.push('الصرف فات الميزانية المحددة');
  if (timePct >= 0.5 && achievedPct * 100 < f.stopBelowPct * expectedNow) reasons.push(`عند ${Math.round(timePct * 100)}% من المدة النتيجة ${Math.round(Math.min(achievedPct, 9.99) * 100)}% من الهدف (شرط الإيقاف: أقل من ${f.stopBelowPct}% من المتوقع)`);
  const done = f.elapsed >= f.days;
  const verdict = reasons.length ? 'stop' : done ? (achievedPct >= 1 ? 'success' : 'fail') : onTrack ? 'continue' : 'watch';
  const pct = (x) => (Number.isFinite(x) ? Math.round(x * 100) : null);
  return {
    ok: true, name: clean(i.name, 120), metric: clean(i.metric, 80), verdict, reasons,
    achievedPct: pct(achievedPct), expectedPct: pct(expectedNow), timePct: pct(timePct), budgetPct: pct(budgetPct), gapPct: Number.isFinite(achievedPct) ? pct(achievedPct - expectedNow) : null,
    remainingBudget: r2(f.budget - f.spent),
    note: higher ? 'المقارنة خطّية (نص المدة ⇒ نص الهدف) ومحسوبة بأرقامك أنت. القرار ليك؛ ما يتسجل والو.' : '«الأقل أحسن»: نقارنو القيمة الحالية بالهدف مباشرة. القرار ليك؛ ما يتسجل والو.',
  };
}
module.exports.experiment = experiment;
