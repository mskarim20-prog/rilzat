// الربط بين المعلومات (SPEC F-24، جزء القواعد): وسوم كيانات من نص العنوان والوصف برك — بلد، منتج، نشاط.
// ما نخترعوش: الوسم يظهر غير إذا الكلمة موجودة فعلا في النص. بلا embeddings وبلا LLM (يحتاجو مفتاح).
// العربية بالكلمات (بعد نزع و/ب/ل/ف/ك/ال) باش «الأتمتة» ما تولّيش «آلات».
'use strict';
const norm = (s) => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652\u0640]/g, '');
const PRE = ['وبال', 'وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'و', 'ب', 'ل', 'ف'];
function arWords(t) {
  const out = new Set();
  for (const w of t.split(/[^\u0621-\u064A]+/)) { if (!w) continue; out.add(w); for (const p of PRE) if (w.startsWith(p) && w.length - p.length >= 3) out.add(w.slice(p.length)); }
  return out;
}
// [type, k, label, en/fr regex (lowercased text), Arabic words (exact, after prefix strip), Arabic stems (word startsWith, ≥4 letters)]
const DICT = [
  ['country', 'china', 'الصين', /\b(china|chinese|chine|shenzhen|guangzhou|yiwu|alibaba|1688|canton fair)\b/, ['صين', 'صيني', 'صينيه', 'شنزن', 'ايوو'], []],
  ['country', 'algeria', 'الجزائر', /\b(algeria|alg[eé]rie|dz)\b/, ['جزائر', 'جزائري', 'جزائريه'], []],
  ['country', 'turkey', 'تركيا', /\b(turkey|t[uü]rkiye|istanbul)\b/, ['تركيا', 'تركي', 'تركيه', 'اسطنبول'], []],
  ['country', 'uae', 'الإمارات', /\b(uae|dubai|emirates)\b/, ['امارات', 'دبي'], []],
  ['country', 'usa', 'أمريكا', /\b(usa|united states|america|american)\b/, ['امريكا', 'امريكي', 'امريكيه'], []],
  ['country', 'saudi', 'السعودية', /\b(saudi|ksa|riyadh)\b/, ['سعوديه', 'رياض'], []],
  ['country', 'europe', 'أوروبا', /\b(europe|european|union europ\w+)\b/, ['اوروبا', 'اوروبي', 'اوروبيه'], []],
  ['product', 'cctv', 'كاميرات مراقبة', /\b(cctv|ip cameras?|security cameras?|nvr|dvr|hikvision|dahua|ezviz|surveillance)\b/, ['مراقبه', 'تيليسورفايونس'], []],
  ['product', 'alarm', 'إنذار', /\b(alarms?|intrusion|ajax systems|motion sensors?)\b/, ['انذار', 'حساس', 'حساسات'], []],
  ['product', 'solar', 'طاقة شمسية', /\b(solar|photovolta\w+|pv panels?)\b/, ['شمسي', 'شمسيه'], []],
  ['product', 'ai', 'ذكاء اصطناعي', /\b(artificial intelligence|chatgpt|openai|llms?|machine learning|intelligence artificielle)\b/, ['اصطناعي'], []],
  ['product', 'realestate', 'عقار', /\b(real estate|property|rental (?:property|income|apartment)|apartments?|airbnb)\b/, ['عقار', 'عقاري', 'عقارات', 'شقه', 'شقق', 'كراء'], []],
  ['product', 'machine', 'آلات وتصنيع', /\b(machine(?!\s*learning)s?|machinery|factory|factories|manufactur\w*|production line|cnc|injection mold\w*)\b/, ['الات', 'اله', 'مصنع', 'مصانع', 'تصنيع'], []],
  ['activity', 'import', 'استيراد', /\b(import\w*|sourcing|suppliers?|customs|freight|shipping)\b/, ['استيراد', 'مورد', 'موردين', 'جمارك', 'شحن'], []],
  ['activity', 'ecom', 'تجارة إلكترونية', /\b(e-?commerce|shopify|dropship\w*|amazon fba|online store)\b/, ['الكترونيه', 'متجر'], []],
  ['activity', 'marketing', 'تسويق', /\b(marketing|ads|advertis\w*|branding|funnel)\b/, ['تسويق', 'اشهار', 'اعلان', 'اعلانات'], []],
  ['activity', 'pricing', 'تسعير وهوامش', /\b(pricing|margins?|profit margin|unit economics|break-?even)\b/, ['تسعير', 'هامش', 'تكلفه', 'تكاليف'], []],
  ['activity', 'english', 'الإنجليزية', /\b(english|ielts|toefl|vocabulary)\b/, ['انجليزيه', 'انجليزي', 'انقليزيه'], []],
];
const AI_UP = /(^|[^A-Za-z])A\.?I([^A-Za-z]|$)/; // «AI» بالحروف الكبيرة برك (ماشي j'ai)
function entities(it) {
  if (!it || typeof it !== 'object') return [];
  const raw = [it.title, it.description, it.desc].filter((x) => typeof x === 'string').join(' ').slice(0, 3000);
  if (!raw) return [];
  const t = norm(raw), W = arWords(t);
  const out = [];
  for (const [type, k, label, re, ar, stems] of DICT) {
    const hit = re.test(t) || ar.some((w) => W.has(w)) || stems.some((s) => [...W].some((w) => w.startsWith(s))) || (k === 'ai' && AI_UP.test(raw));
    if (hit) out.push({ type, k, label });
  }
  return out.slice(0, 6);
}
module.exports = { entities, DICT };
