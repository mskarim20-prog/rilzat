// ValueScore /100 بالقواعد (SPEC F-04، المرحلة 2): قيمة المحتوى نفسو، مستقلة عن ذوقك وعن عدد المشاهدات.
// كل نقطة عندها سبب ظاهر. ما فيهاش LLM (الطبقة الثانية بالـLLM تحتاج مفتاح وموافقة).
'use strict';
const { features } = require('./features');
const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
function valueScore(it, f = null) {
  if (!it || typeof it !== 'object') return { score: 0, grade: 'low', reasons: [] }; // حماية دفاعية (مراجعة #15)
  try { f = f && typeof f === 'object' ? f : features(it); } catch { return { score: 0, grade: 'low', reasons: [] }; }
  const parts = [];
  const add = (k, pts, text) => { if (Math.abs(pts) >= 0.5) parts.push({ k, pts: Math.round(pts), text }); };
  add('depth', 35 * f.depth, f.depth >= 0.7 ? 'محتوى عميق' : f.depth >= 0.45 ? 'عمق متوسط' : 'قصير/سطحي');
  add('practical', 20 * f.practical, 'فيه تطبيق عملي (تسعير، موردين، تركيب…)');
  add('edu', 15 * f.edu, 'شرح أو دراسة حالة');
  add('goals', 15 * f.goals, 'قريب من أهدافك (بزنس، استيراد، صناعة، كاميرات…)');
  add('source', it.curated || it.why ? 12 : it.discovered ? 4 : 8, it.curated || it.why ? 'مصدر مختار ومراجَع' : it.discovered ? 'مصدر جديد ما زال ما تراجعش' : 'من حساب في القائمة');
  if (f.hype > 0) add('hype', -30 * f.hype, 'عنوان مبالغ/وعود ربح');
  if ((it.labels || []).length) add('label', -15, 'عليه تنبيه (' + it.labels.map((l) => l.text || l.cat).join('، ').slice(0, 60) + ')');
  const t = it.title || '';
  if ((t.match(/#/g) || []).length >= 3) add('tags', -6, 'هاشتاغات بزاف');
  if (t.replace(/#\S+/g, '').trim().split(/\s+/).filter(Boolean).length <= 2) add('thin', -6, 'عنوان فارغ تقريبا');
  const score = Math.round(clamp(parts.reduce((s, p) => s + p.pts, 0)));
  const grade = score >= 70 ? 'high' : score >= 45 ? 'mid' : 'low';
  return { score, grade, reasons: parts.sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts)).slice(0, 5) };
}
// تقييم التمييز مقابل تصنيف المالك (40 عنصر: useful/trivial): نسبة الأزواج المرتبة صح (AUC) + الدقة عند عتبة
function separation(labeled, threshold = 50) {
  const pos = labeled.filter((x) => x.label === 'useful').map((x) => x.score), neg = labeled.filter((x) => x.label === 'trivial').map((x) => x.score);
  if (!pos.length || !neg.length) return { ok: false, error: 'need both labels' };
  let good = 0; for (const p of pos) for (const n of neg) good += p > n ? 1 : p === n ? 0.5 : 0;
  const acc = (pos.filter((s) => s >= threshold).length + neg.filter((s) => s < threshold).length) / (pos.length + neg.length);
  return { ok: true, auc: +(good / (pos.length * neg.length)).toFixed(3), accuracy: +acc.toFixed(3), n: pos.length + neg.length, passes: good / (pos.length * neg.length) >= 0.75 };
}
module.exports = { valueScore, separation };
