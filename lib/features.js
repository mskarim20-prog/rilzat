// ميزات المحتوى بالكود فقط (بلا ذكاء اصطناعي مدفوع): كلمات، عمق، تطبيق عملي، مبالغة، علاقة بالأهداف
'use strict';
const STOP = new Set(('the a an and or of to in on for with your you is are how what why this that from into my our we it be at as by not no do does can will just get have has about more most when who all out up was were they their them than then here there one new top best video shorts short live part full episode ep vs ' +
  'le la les de des du un une et ou en pour avec sur dans au aux est par plus ce cette qui que comment ' +
  'في من على إلى الى عن مع هذا هذه كيف علاش واش ما لا و أو او ف ب ل ال اللي لي هل كل بين قبل بعد عند حتى انت أنت تاع تاعك هو هي').split(/\s+/));
function norm(t) { return (t || '').toLowerCase().normalize('NFKC').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي'); }
function tokens(t) {
  return [...new Set(norm(t).split(/[^\p{L}\p{N}]+/u).map((w) => w.replace(/^(وال|بال|لل|ال)(?=\S{3,})/, '').replace(/^(.{4,}?)(ات|ين|ون)$/, '$1').replace(/^(.{4,}?)(s|es)$/, '$1'))
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w)))];
}
// jaccard يتعاود آلاف المرات في التنويع/الترتيب: نحفظو Set لكل مصفوفة كلمات (WeakMap) بدل ما نبنيوه في كل مرة. النتيجة ما تتبدلش.
const SETS = new WeakMap();
const setOf = (arr) => { let s = SETS.get(arr); if (!s) { s = new Set(arr); SETS.set(arr, s); } return s; };
function jaccard(a, b) { if (!a.length || !b.length) return 0; const B = setOf(b); let i = 0; for (const x of a) if (B.has(x)) i++; return i / (a.length + b.length - i); }
const count = (re, s) => (s.match(re) || []).length;
const HYPE = /(millionaire|billionaire|get rich|make you rich|rich in 20|rich quick|quit your job|secret|nobody tells|no one tells|insane|shocking|crazy|you won'?t believe|passive income|\$\s?\d+k?\s?(a|per|\/)\s?(day|week|month)|lambo|luxury|مليونير|ملياردير|الثراء|اغتن|سر\s|أسرار|اسرار|صادم|لن تصدق|ربح سريع|بدون راس مال|دخل سلبي|richesse|millionnaire|secret|choquant|🔥|💰|🤑|💸|!!)/gi;
const EDU = /(how to|how i|how we|guide|explained|explain|explanation|tutorial|how buyers|inside|lesson|case study|step by step|strategy|strategies|analysis|breakdown|framework|lecture|course|process|vs\.?|comparison|review|كيف|شرح|دليل|دراسه|دراسة|خطوات|تحليل|استراتيجي|درس|دورة|مراحل|مقارنه|مقارنة|طريقه|طريقة|comment|analyse|étude|explication|leçon)/gi;
const PRACTICAL = /(apply|implement|setup|set up|install|installation|pricing|price|cost|sourcing|supplier|margin|profit margin|cash ?flow|template|checklist|business model|sell|sales|marketing|negotiat|طبق|تطبيق|تركيب|تسعير|سعر|تكلفه|تكلفة|مورد|موردين|هامش|سيوله|سيولة|نموذج عمل|بيع|مبيعات|تسويق|تفاوض|عملي|installation|prix|coût|fournisseur|vente)/gi;
const GOALS = /(vortech|cctv|camera|caméra|alarm|alarme|hikvision|dahua|ezviz|security system|import|export|china|chinese|alibaba|1688|canton|factory|factories|manufactur|production line|industrial|industry|machine|مصنع|مصانع|صناعه|صناعة|تصنيع|خط انتاج|خط إنتاج|استيراد|تصدير|الصين|صيني|الجزائر|algeria|algérie|algerie|e-?commerce|ecommerce|تجاره|تجارة|business|entrepreneur|startup|مشروع|مشاريع|شركه|شركة|invest|استثمار|real estate|عقار|immobilier|automation|أتمته|أتمتة|robot|ai\b|الذكاء الاصطناعي|cash ?flow|wealth|ثروه|ثروة|management|إداره|إدارة|leadership|قياده|قيادة|supply chain|logistic)/gi;
function durationOf(it) { return it.duration || (it.stats && it.stats.duration) || null; }
function features(it) {
  const title = it.title || ''; const desc = (it.description || '').slice(0, 600); const text = title + ' ' + desc;
  const hype = Math.min(1, count(HYPE, title) * 0.45 + count(HYPE, desc) * 0.1 + (/[A-Z]{6,}/.test(title) ? 0.2 : 0));
  const edu = Math.min(1, count(EDU, title) * 0.5 + count(EDU, desc) * 0.1);
  const practical = Math.min(1, count(PRACTICAL, title) * 0.4 + count(PRACTICAL, desc) * 0.1);
  const goals = Math.min(1, count(GOALS, title) * 0.35 + count(GOALS, desc) * 0.08);
  const dur = durationOf(it);
  let depth = dur ? (dur < 60 ? 0.2 : dur < 300 ? 0.45 : dur < 1200 ? 0.75 : dur < 3600 ? 0.9 : 0.85) : (it.short ? 0.3 : 0.6);
  const words = title.replace(/#\S+/g, '').trim().split(/\s+/).filter(Boolean).length;
  depth += 0.25 * edu - 0.4 * hype + (desc.length > 300 ? 0.08 : desc.length < 40 ? -0.05 : 0) + (it.why ? 0.15 : 0) - (words <= 3 ? 0.1 : 0) - ((title.match(/#/g) || []).length >= 2 ? 0.1 : 0) - (/#shorts?\b/i.test(text) ? 0.1 : 0);
  depth = Math.max(0, Math.min(1, depth));
  return { tokens: tokens(title), descTokens: tokens(desc).slice(0, 25), hype: +hype.toFixed(3), edu: +edu.toFixed(3), practical: +practical.toFixed(3), goals: +goals.toFixed(3), depth: +depth.toFixed(3), dur, short: !!it.short };
}
module.exports = { features, tokens, jaccard, norm };
