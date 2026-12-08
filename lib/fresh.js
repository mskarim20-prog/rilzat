'use strict';
// v35: «ديما الجديد» وما يتعاودش.
// - canonId: معرّف الفيديو الأصلي (منصة + ID) مهما كان الرابط أو المصدر؛ يستعملو الدمج، والسيرفر، والجهاز (نفس الدالة في public/app.js: cidOf)
// - dedupeById: فيديو واحد برك حتى كان جا من مصدرين/مجالين/رابطين
// - seenSet: الفيديوهات لي شافها المستعمل (إشارات watch/skip/complete/rewatch فيها seen:true، ولا شاف منها 2 ثواني فما فوق)
// - freshOrder: الأجدد أولا حسب تاريخ النشر؛ الترتيب القديم (قيمة، تغطية المجالات، فلترة الشركات) يبقى فقط داخل نفس الفترة
const FRESH_BUCKET_MS = 6 * 3600e3;
const VIEW = ['watch', 'skip', 'complete', 'rewatch'];
const SEEN_MIN_MS = 2000;

function canonId(it) {
  if (!it) return '';
  const p = String(it.platform || ''); const u = String(it.url || ''); const id = String(it.id || '');
  if (p === 'youtube') {
    let v = /^[\w-]{6,20}$/.test(id) ? id : '';
    if (!v) { const m = (u || id).match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{6,20})/); v = m ? m[1] : ''; }
    return v ? 'youtube:' + v : String(it.key || '');
  }
  if (p === 'tiktok') { const m = (u || id).match(/\/video\/(\d{8,25})/) || (/^\d{8,25}$/.test(id) ? [0, id] : null); return m ? 'tiktok:' + m[1] : String(it.key || '');  }
  if (p === 'instagram') { const m = (u || id).match(/instagram\.com\/(?:p|reel|reels|tv)\/([\w-]{5,40})/) || (/^[\w-]{5,40}$/.test(id) ? [0, id] : null); return m ? 'instagram:' + m[1] : String(it.key || ''); }
  if (p === 'facebook') { const m = (u || id).match(/(?:\/reel\/|\/videos\/(?:[\w.-]+\/)?|[?&]v=)(\d{6,25})/) || (/^\d{6,25}$/.test(id) ? [0, id] : null); return m ? 'facebook:' + m[1] : String(it.key || ''); }
  return String(it.key || '');
}
const quality = (x) => (x.why ? 4 : 0) + (x.curated ? 2 : 0) + (x.stats && Object.keys(x.stats).length ? 1 : 0);
// أول ظهور يبقى في مكانو؛ إذا النسخة الجاية أحسن (فيها «علاش يفيدك»/مختارة) تعوّضو فقط
function dedupeById(items) {
  const at = new Map(); const out = [];
  for (const it of items) {
    const c = canonId(it); if (!c) { out.push(it); continue; }
    if (!at.has(c)) { at.set(c, out.length); out.push(it); continue; }
    const j = at.get(c); if (quality(it) > quality(out[j])) out[j] = it;
  }
  return out;
}
// signals: [{key,type,ms,seen,...}]، byKey: Map key→canonId اختياري (الإشارة تحفظ key برك)
function seenSet(signals, keyToCanon) {
  const s = new Set();
  for (const x of signals || []) {
    if (!x || !VIEW.includes(x.type)) continue;
    if (x.seen === true || ((x.type === 'watch' || x.type === 'complete' || x.type === 'rewatch') && (+x.ms || 0) >= SEEN_MIN_MS)) s.add(keyToCanon ? keyToCanon(x.key) : x.key);
  }
  return s;
}
const stamp = (it) => { const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(it.published || '') ? it.published + 'T12:00:00Z' : it.published); return Number.isFinite(t) ? t : 0; };
// ترتيب مستقر: الفترة الأحدث أولا (6 ساعات)، وداخل الفترة نخلّيو الترتيب لي جاء من rankItems
function freshOrder(ranked, bucketMs = FRESH_BUCKET_MS) {
  const b = (it) => Math.floor(stamp(it) / bucketMs);
  return ranked.map((it, i) => ({ it, i, b: b(it) })).sort((x, y) => y.b - x.b || x.i - y.i).map((x) => x.it);
}

// v36: «ماكش حاط ريلزات الفايس والتيك والانستا»: بعد الترتيب بالأحدث، نوزّعو الريلزات (TikTok/Instagram/Facebook) بانتظام:
// كل ثالث بطاقة ريلز (المواضع 3، 6، 9…) ما دام كاين. داخل كل نوع يبقى الترتيب لي جاء (الأحدث أولا).
const REEL_PLATFORMS = ['tiktok', 'instagram', 'facebook'];
const isReel = (it) => REEL_PLATFORMS.includes(it && it.platform);
function interleaveReels(ordered, every = 3) {
  const reels = ordered.filter(isReel), rest = ordered.filter((x) => !isReel(x));
  if (!reels.length || !rest.length) return ordered;
  // v36: بين خانات الريلز ندوّرو على المنصات (TikTok ← Instagram ← Facebook ← …)؛ كل منصة تحافظ على ترتيبها (الأجدد الأول). منصة خاوية نتخطاوها.
  const q = {}; for (const p of REEL_PLATFORMS) q[p] = reels.filter((x) => x.platform === p);
  let rot = 0; const nextReel = () => { for (let k = 0; k < REEL_PLATFORMS.length; k++) { const p = REEL_PLATFORMS[(rot + k) % REEL_PLATFORMS.length]; if (q[p].length) { rot = (rot + k + 1) % REEL_PLATFORMS.length; return q[p].shift(); } } return null; };
  const out = []; let left = reels.length, o = 0;
  while (left > 0 || o < rest.length) {
    const slot = out.length + 1;
    if (left > 0 && (slot % every === 0 || o >= rest.length)) { out.push(nextReel()); left--; }
    else out.push(rest[o++]);
  }
  return out;
}

module.exports = { interleaveReels, isReel, REEL_PLATFORMS, canonId, dedupeById, seenSet, freshOrder, stamp, FRESH_BUCKET_MS, SEEN_MIN_MS, VIEW };
