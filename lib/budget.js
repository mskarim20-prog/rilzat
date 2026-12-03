// قفل الميزانية: كل نداء LLM مستقبلي لازم يدير await budget.reserve(costUsd) قبل ما يبعث.
// العدّاد ذرّي في Redis (INCRBY بالميكرو-دولار) على مفتاح الشهر؛ إذا تعدّى السقف نرجعو ونرفضو.
'use strict';
const fs = require('fs');
const path = require('path');
const kv = require('./kv');
const CFG = path.join(__dirname, '..', 'config', 'budget.json');
let override = null; // للاختبارات برك (ما يتوصلش من HTTP)
const cfg = () => { if (override) return override; try { return JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch { return { monthlyCapUsd: 0, allowFreeCalls: true }; } };
const month = (d = new Date()) => d.toISOString().slice(0, 7);
const key = (m = month()) => kv.k('budget:llm:' + m);
let local = {}; let localSvc = {};
const svcKey = (m = month()) => kv.k('budget:svc:' + m);
const svcName = (s) => (typeof s === 'string' && /^[a-z0-9_-]{1,30}$/.test(s) ? s : 'other'); // احتياطي كي Redis مطفي (ما ينجاش من إعادة التشغيل، لهذا السقف يبقى صارم)
class BudgetExceeded extends Error { constructor(m) { super(m); this.code = 'BUDGET'; } }

async function reserve(usd, service) {
  const svc = svcName(service);
  const c = cfg(); const micro = Math.ceil(Math.max(0, +usd || 0) * 1e6); const capMicro = Math.round((+c.monthlyCapUsd || 0) * 1e6);
  if (micro === 0) { if (c.allowFreeCalls) return { ok: true, free: true }; throw new BudgetExceeded('free calls disabled'); }
  if (micro > capMicro) throw new BudgetExceeded(`cap $${c.monthlyCapUsd}`);
  let total;
  if (kv.enabled) {
    // إذا Redis ما جاوبش نرفضو (fail-closed): ما نصرفو والو بلا عدّاد مضمون
    try { total = await kv.cmd(['INCRBY', key(), micro]); } catch (e) { throw new BudgetExceeded('store unavailable'); }
    if (total === micro) await kv.cmd(['EXPIRE', key(), 60 * 864e2]).catch(() => {});
    if (total > capMicro) { await kv.cmd(['DECRBY', key(), micro]).catch(() => {}); throw new BudgetExceeded(`cap $${c.monthlyCapUsd}`); }
    kv.cmd(['HINCRBY', svcKey(), svc, micro]).catch(() => {}); // تفصيل للعرض برك؛ السقف يعتمد على العدّاد الرئيسي
  } else {
    const m = month(); total = (local[m] || 0) + micro; if (total > capMicro) throw new BudgetExceeded(`cap $${c.monthlyCapUsd}`); local[m] = total;
    const ls = (localSvc[m] = localSvc[m] || {}); ls[svc] = (ls[svc] || 0) + micro;
  }
  return { ok: true, spentUsd: total / 1e6, capUsd: c.monthlyCapUsd };
}
async function status() {
  const c = cfg(); let spent = 0; let by = {}; let known = true;
  try {
    if (kv.enabled) { spent = +(await kv.cmd(['GET', key()])) || 0; const h = await kv.cmd(['HGETALL', svcKey()]).catch(() => null); if (Array.isArray(h)) for (let i = 0; i + 1 < h.length; i += 2) by[h[i]] = +h[i + 1] || 0; }
    else { spent = local[month()] || 0; by = { ...(localSvc[month()] || {}) }; }
  } catch { known = false; }
  const byService = Object.fromEntries(Object.entries(by).map(([k2, v]) => [k2, v / 1e6]));
  return { month: month(), capUsd: c.monthlyCapUsd, spentUsd: spent / 1e6, byService, known, freeOnly: !(+c.monthlyCapUsd > 0) };
}
module.exports = { reserve, status, BudgetExceeded, _key: key, _setCfg: (o) => { override = o; }, _resetLocal: () => { local = {}; localSvc = {}; } };
