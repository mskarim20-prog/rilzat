'use strict';
// v32: سطر «من وصف الفيديو» بالقواعد (بلا LLM، بلا شبكة، بلا اختراع): أول جملة مفيدة من وصف الفيديو نفسو.
// نحيّدو: الروابط، الهاشتاغ، المنشن، الإعلان والترويج ووعود الربح. إذا ما لقيناش جملة صالحة → null (ما نخترعوش حاجة).
const PROMO = /(thanks for watching|online school|study in|enroll|course|webinar|free sample|free |download|welcome|our channel|this channel|channel is|enjoy |subscribe|follow (me|us)|like (and|&)|link in|in (the )?bio|discount|coupon|promo ?code|use code|giveaway|sponsor|affiliate|whats ?app|telegram|instagram|facebook|tiktok|click|visit|order now|shop now|buy now|all rights|copyright|©|join (my|our)|business inquir|guarantee|get rich|risk[- ]free|passive income|اشترك|اشتركوا|تابعنا|تابعونا|رابط|كود خصم|خصم|اطلب|اتصل|للتواصل|واتس|تلغرام|تيليجرام|انستغرام|إنستغرام|فيسبوك|سجل|لايك|اللايك|ربح مضمون|مضمون|اربح|بدون مخاطر|للإعلان|حقوق|قناتنا|قناة |أهلا بك|أهلاً بك|مرحبا بكم|لينك|مجموعة|تحميل|حمّل|حمل |الربح من|ربح من|مجانية|الكتاب|كورس|دورة|تفاصيل)/i;
function clean(s) {
  return String(s || '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/[#@][\p{L}\p{N}_]+/gu, ' ')
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, ' ')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')
    .replace(/[ \t]+/g, ' ');
}
const stems = (t) => new Set((String(t || '').toLowerCase().match(/[\p{L}]{3,}/gu) || []).map((w) => w.replace(/^(ال|وال|بال|لل)/, '')).filter((w) => w.length >= 3));
function autoWhy(it, max = 120) {
  const tw = stems(it && it.title);
  const d = it && it.description; if (!d || typeof d !== 'string') return null;
  const parts = clean(d.slice(0, 1500)).split(/[\n\r]+|(?<=[.!?؟])\s+/).map((x) => x.trim()).filter(Boolean);
  for (const p of parts.slice(0, 8)) {
    const letters = (p.match(/\p{L}/gu) || []).length;
    if (letters < 25) continue;
    if (PROMO.test(p)) continue;
    const upper = (p.match(/\p{Lu}/gu) || []).length; if (upper / letters > 0.6) continue; // صراخ/عناوين
    const sym = (p.match(/[^\p{L}\p{N}\s.,!?؟،:'"()\-–]/gu) || []).length; if (sym / p.length > 0.15) continue;
    const pw = stems(p); let inter = 0; for (const w of pw) if (tw.has(w)) inter++;
    if (tw.size >= 2 && inter < (tw.size >= 5 ? 2 : 1)) continue; // لازم تخص موضوع العنوان (يحيّد نص القناة العام)
    if (pw.size && inter / pw.size > 0.8) continue; // تعاود العنوان برك: ما تزيدش حاجة
    let t = p.replace(/^[\s\-–—•*·:|]+|[\s\-–—•*·:|]+$/g, '');
    if (t.length > max) { t = t.slice(0, max); const i = t.lastIndexOf(' '); if (i > max * 0.6) t = t.slice(0, i); t = t.replace(/[\s,.;:،\-]+$/, '') + '…'; }
    return t;
  }
  return null;
}
module.exports = { autoWhy };
