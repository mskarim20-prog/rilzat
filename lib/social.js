'use strict';
// روابط فيديو عامة من TikTok / Instagram / Facebook يضيفها المالك (REQUEST-SOCIAL-MULTIPLATFORM-01، دفعة 1)
// - بلا دخول، بلا scraping، بلا جلب لأي رابط يدخلو المستعمل: نعاودو نبنيو رابط قانوني (canonical) من أجزاء متحقق منها.
// - التحقق الوحيد عبر الشبكة: TikTok oEmbed العام (https://www.tiktok.com/oembed) — مستضيف ثابت، بلا مفتاح.
// - Instagram/Facebook oEmbed يحتاجو توكن تطبيق Meta (حساب مطوّر) ⇒ «غير متحقق منه» وما يظهرش في الفيد (قاعدة: ما نعرضوش حاجة ما تحققناش منها).
const PLATFORMS = ['tiktok', 'instagram', 'facebook'];
const MAX_ITEMS = 300;
const fail = (error, status = 400) => ({ ok: false, error, status });

function parse(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > 500 || /[\s<>"'\u0000-\u001f\u007f]/.test(s)) return null;
  let u; try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  const host = u.hostname.toLowerCase(); const p = u.pathname.replace(/\/+$/, '');
  let m;
  if (['www.tiktok.com', 'tiktok.com', 'm.tiktok.com'].includes(host)) {
    m = p.match(/^\/@([A-Za-z0-9._]{2,24})\/video\/(\d{8,25})$/);
    if (!m) return null;
    return { platform: 'tiktok', id: m[2], account: '@' + m[1], url: `https://www.tiktok.com/@${m[1]}/video/${m[2]}` };
  }
  if (['www.instagram.com', 'instagram.com'].includes(host)) {
    m = p.match(/^\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,40})$/);
    if (!m) return null;
    const kind = m[1] === 'reels' ? 'reel' : m[1];
    return { platform: 'instagram', id: m[2], url: `https://www.instagram.com/${kind}/${m[2]}/` };
  }
  if (['www.facebook.com', 'facebook.com', 'm.facebook.com', 'web.facebook.com'].includes(host)) {
    if ((m = p.match(/^\/reel\/(\d{6,25})$/))) return { platform: 'facebook', id: m[1], url: `https://www.facebook.com/reel/${m[1]}` };
    if ((m = p.match(/^\/([A-Za-z0-9.]{2,80})\/videos\/(?:[A-Za-z0-9._-]{1,80}\/)?(\d{6,25})$/))) return { platform: 'facebook', id: m[2], account: m[1], url: `https://www.facebook.com/${m[1]}/videos/${m[2]}/` };
    if (p === '/watch' && /^\d{6,25}$/.test(u.searchParams.get('v') || '')) { const v = u.searchParams.get('v'); return { platform: 'facebook', id: v, url: `https://www.facebook.com/watch/?v=${v}` }; }
    return null;
  }
  return null; // روابط مختصرة (vm.tiktok.com، fb.watch…) مرفوضة: يلزم نتبعو تحويل لموقع مجهول
}

// سبب الرفض (للواجهة واللوغ، بلا ما نسجلو الرابط نفسو)
const REJECT_MSG = {
  short: 'هذا رابط مختصر (vm.tiktok.com / fb.watch): حلّو في المتصفح وانسخ الرابط الكامل. ما نتبعوش التحويلات لأسباب أمنية.',
  host: 'نقبلو غير روابط tiktok.com و instagram.com و facebook.com.',
  scheme: 'الرابط لازم يبدا بـ https:// وبلا اسم مستخدم ولا منفذ.',
  format: 'الرابط لازم يكون رابط فيديو عام كامل (فيه /video/ أو /reel/ أو /videos/).',
};
function rejectReason(raw) {
  let u; try { u = new URL(String(raw || '').trim()); } catch { return 'format'; }
  const h = u.hostname.toLowerCase();
  if (/^(vm|vt)\.tiktok\.com$|^fb\.watch$|^(www\.)?instagr\.am$/.test(h)) return 'short';
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return 'scheme';
  if (!/(^|\.)(tiktok|instagram|facebook)\.com$/.test(h)) return 'host';
  return 'format';
}
const cleanText = (t, max) => (typeof t === 'string' ? t.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

// تحقق TikTok عبر oEmbed العام. fetchJSON(url) ⇒ {status, json}. ما نرجعوش إلا حقول نصية منظفة.
async function verify(p, fetchJSON) {
  const now = new Date().toISOString();
  if (p.platform !== 'tiktok') return { status: 'unverified', checkedAt: now, note: 'needs-meta-app-token' };
  let r; try { r = await fetchJSON('https://www.tiktok.com/oembed?url=' + encodeURIComponent(p.url)); } catch { return { status: 'error', checkedAt: now }; }
  if (!r || r.status === 404 || r.status === 400 || r.status === 403) return { status: 'unavailable', checkedAt: now };
  if (r.status !== 200 || !r.json || typeof r.json !== 'object') return { status: 'error', checkedAt: now };
  const j = r.json;
  // TikTok يرجّع 200 حتى لفيديو ما كاينش (رد مختصر بلا عنوان/صاحب). ما نعتبروهش تحقق إلا إذا فيه العنوان والصاحب ورقم الفيديو نفسو
  if (j.embed_product_id != null && String(j.embed_product_id) !== p.id) return { status: 'mismatch', checkedAt: now };
  if (!cleanText(j.author_name, 80) || typeof j.title !== 'string') return { status: 'unverified', checkedAt: now, note: 'oembed-minimal' };
  const authorUrl = typeof j.author_url === 'string' ? j.author_url : '';
  const acc = (authorUrl.match(/^https:\/\/www\.tiktok\.com\/(@[A-Za-z0-9._]{2,24})\/?$/) || [])[1];
  if (j.provider_name && String(j.provider_name).toLowerCase() !== 'tiktok') return { status: 'error', checkedAt: now };
  if (!acc) return { status: 'unverified', checkedAt: now, note: 'oembed-no-author' }; // بلا صاحب واضح ما نعتبروهش تحقق
  if (p.account && acc.toLowerCase() !== p.account.toLowerCase()) return { status: 'mismatch', checkedAt: now };
  return { status: 'verified', checkedAt: now, meta: { title: cleanText(j.title, 200), author: cleanText(j.author_name, 80), account: acc || p.account || '' } };
}

function normalize(st) {
  const s = st && typeof st === 'object' && !Array.isArray(st) ? st : {};
  return { items: Array.isArray(s.items) ? s.items.filter((x) => x && typeof x === 'object' && PLATFORMS.includes(x.platform) && typeof x.url === 'string') : [] };
}
const keyOf = (x) => `${x.platform}:${x.url}`;
const idKey = (x) => `${x.platform}:${x.id}`;
// العناصر لي تظهر في الفيد: متحقق منها برك
function feedItems(st) {
  return normalize(st).items.filter((x) => x.status === 'verified').map((x) => ({
    platform: x.platform, url: x.url, id: x.url, key: keyOf(x), kind: 'video', social: true, domain: x.domain,
    title: x.title || (x.meta && x.meta.title) || '', account: (x.meta && x.meta.account) || x.account || '', channel: (x.meta && x.meta.author) || x.account || '',
    published: x.addedAt, why: x.note || undefined, metrics: 'none',
  }));
}

// add/edit/delete على الحالة (بلا I/O). domainOk(code) ⇒ المجال معروف. rulesOk(text) ⇒ null أو سبب الرفض
function add(st, parsed, fields, domainOk, rulesOk) {
  if (!parsed) return fail('url');
  if (st.items.length >= MAX_ITEMS) return fail('full', 409);
  if (st.items.some((x) => idKey(x) === idKey(parsed))) return fail('duplicate', 409);
  const f = fields || {};
  if (!domainOk(f.domain)) return fail('domain');
  const title = cleanText(f.title, 200); const note = cleanText(f.note, 300);
  const why = rulesOk(`${title} ${note}`); if (why) return fail('rules');
  const item = { platform: parsed.platform, id: parsed.id, url: parsed.url, account: parsed.account || '', domain: f.domain, title, note, status: 'pending', addedAt: new Date().toISOString() };
  st.items.push(item);
  return { ok: true, item };
}
function edit(st, key, fields, domainOk, rulesOk) {
  const it = st.items.find((x) => idKey(x) === key); if (!it) return fail('item', 404);
  const f = fields || {};
  if (f.domain !== undefined) { if (!domainOk(f.domain)) return fail('domain'); it.domain = f.domain; }
  const title = f.title !== undefined ? cleanText(f.title, 200) : it.title; const note = f.note !== undefined ? cleanText(f.note, 300) : it.note;
  if (rulesOk(`${title} ${note}`)) return fail('rules');
  it.title = title; it.note = note;
  return { ok: true, item: it };
}
function remove(st, key) {
  const n = st.items.length; st.items = st.items.filter((x) => idKey(x) !== key);
  return st.items.length === n ? fail('item', 404) : { ok: true };
}
function applyCheck(st, key, res) {
  const it = st.items.find((x) => idKey(x) === key); if (!it) return false;
  it.status = res.status; it.checkedAt = res.checkedAt; if (res.note) it.checkNote = res.note; else delete it.checkNote;
  if (res.meta) it.meta = res.meta; else if (res.status !== 'verified') delete it.meta;
  return true;
}


// ---------- عناصر اختارها البوت (REQUEST-SOCIAL-BOT-01) ----------
// البوت (ريلزات الفايدة) يقلّب كل صباح على فيديوهات عامة ويتحقق منها بنفسو (الحساب يبان في قائمة فيديوهات الحساب العامة،
// والرقم والتاريخ والصاحب يتطابقو). هنا ما نثقوش في الملف: نعاودو نتحققو من الشكل ونبنيو الرابط القانوني، ونطبقو قواعد المحتوى.
const BOT_MAX = 120;
// 'yt-dlp-url' = Instagram/Facebook: الرابط الفردي تحقق منو yt-dlp بلا دخول (ID حقيقي + صاحب + تاريخ رفع)؛ يلزم معاه verified:true + verified_at (v36)
const BOT_METHODS = ['yt-dlp-account-listing', 'oembed', 'manual-web', 'yt-dlp-url'];
const META_BOT_MAX_AGE = 45 * 864e5; // IG/FB: أقدم من 45 يوم ما يبانش (البوت يحذفو هو بعد 45 يوم)
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/; const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
function validDate(s, now, maxFutureMs) { const t = Date.parse(s); return typeof s === 'string' && s.length <= 40 && Number.isFinite(t) && t <= now + maxFutureMs && t > Date.UTC(2015, 0, 1); }
// raw = محتوى social-bot.json ({items:[...]}). domainOk(code) ، rulesOk(text) ⇒ null أو سبب. يرجّع عناصر جاهزة للفيد + عدد المرفوضة
// قواعد المحتوى (review #23): rulesOk في السيرفر = checkRules(نص، 'video') — نفس القواعد تاع الفيد (config/blocklist.json + فلتر السياسة lib/rules.js).
//   تتطبق على العنوان + «علاش يفيدك» + اسم الصاحب. أمثلة مرفوضة: «ربح مضمون 100%»، وعود الثراء، ربا/قروض بالفايدة، رافعة/فيوتشرز/أوبشنز، سياسة.
//   الكريبتو: البوت ما يزيدوش إلا تحذير/معلومة مع «غير قانوني في الجزائر». الفيد يعاود يطبق applyContentRules على كل عنصر (طبقة ثانية).
//   مقبول: شروحات عملية (تجارة إلكترونية، استيراد، إنجليزية، تقنية كاميرات، مالية إسلامية للتعلم). أي عنصر يطيح في القواعد يتحذف بصمت (rejected++).
function botItems(raw, domainOk, rulesOk, now = Date.now()) {
  const list = raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items.slice(0, BOT_MAX) : [];
  const out = []; const seen = new Set(); let rejected = 0;
  for (const x of list) {
    const ok = (() => {
      if (!x || typeof x !== 'object' || x.verified_by !== 'bot' || !PLATFORMS.includes(x.platform)) return null;
      const p = parse(x.url); if (!p || p.platform !== x.platform || String(x.id || '') !== p.id) return null;
      if (p.account && String(x.account || '').toLowerCase() !== p.account.toLowerCase()) return null;
      const chk = x.check && typeof x.check === 'object' ? x.check : null;
      if (!chk || !BOT_METHODS.includes(chk.method) || !validDate(chk.at, now, 36e5)) return null;
      if (!(ISO_DAY.test(x.published) || ISO_TS.test(x.published)) || !validDate(x.published, now, 864e5)) return null;
      // v36: Instagram/Facebook يبانو غير إذا البوت تحقق منهم بنفسو (yt-dlp-url + verified:true + verified_at صحيح + مش قديم بزاف)؛ بلا هذا يتحذفو (ما نعرضوش حاجة ما تحققناش منها)
      const meta = x.platform === 'instagram' || x.platform === 'facebook';
      if (meta && (chk.method !== 'yt-dlp-url' || x.verified !== true || !validDate(x.verified_at, now, 36e5) || Date.parse(x.published) < now - META_BOT_MAX_AGE)) return null;
      if (!domainOk(x.domain)) return null;
      const title = cleanText(x.title, 200); const why = cleanText(x.why, 200); const author = cleanText(x.author, 80);
      if (!title || rulesOk(`${title} ${why} ${author}`)) return null;
      const key = keyOf(p); if (seen.has(idKey(p))) return null; seen.add(idKey(p));
      return { platform: p.platform, url: p.url, id: p.url, key, kind: 'video', social: true, domain: x.domain, title, account: p.account || cleanText(x.account, 80), channel: author || p.account || '',
        published: x.published, why: why || undefined, metrics: 'none', verifiedBy: 'bot', checkedAt: chk.at, checkMethod: chk.method,
        ...(meta ? { verified: true, verifiedAt: x.verified_at, older: x.older === true || Date.parse(x.published) < now - 14 * 864e5 } : {}) };
    })();
    if (ok) out.push(ok); else rejected++;
  }
  return { items: out, rejected };
}

module.exports = { botItems, BOT_MAX, BOT_METHODS, META_BOT_MAX_AGE, REJECT_MSG, rejectReason, add, edit, remove, applyCheck, idKey, PLATFORMS, MAX_ITEMS, parse, verify, normalize, feedItems, keyOf, cleanText, fail };
