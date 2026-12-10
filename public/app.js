'use strict';
/* ريلزات v38 — فيد عمودي كامل الشاشة (vanilla JS، بلا build) */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
// بيانات الجهاز ممكن تكون خايبة (نسخة قديمة، تلف): ما نخليوهاش توقف التطبيق من أول شاشة
function plainObj(o) { return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
function normSaved(a) { return Array.isArray(a) ? a.filter((x) => x && typeof x === 'object' && typeof x.key === 'string') : []; }
const S = {
  tab: 'videos', domain: 'all', meta: null, items: { videos: [], news: [] }, list: [], idx: -1,
  players: [], active: null, sound: false, rate: 1, since: null, timers: {}, watch: null, sigOff: false,
  settings: Object.assign({ autoNext: true, arDefault: true }, plainObj(LS.get('rilzat:settings', {}))),
  saved: normSaved(LS.get('rilzat:saved', [])), cap: {}, sheet: null,
};
const DOM_AR = {};
const PLAT = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };
const isArabic = (t) => /[\u0600-\u06FF]/.test(t || '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const num = (n) => (n == null || isNaN(n) ? null : nf.format(n));
const ts = (iso) => { if (!iso) return NaN; return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + 'T12:00:00Z' : iso); };
function ago(iso) {
  const t = ts(iso); if (isNaN(t)) return '';
  const m = Math.round((Date.now() - t) / 6e4);
  if (m < 60) return `منذ ${Math.max(1, m)} دقيقة`;
  const h = Math.round(m / 60); if (h < 24) return `منذ ${h} ${h <= 10 ? 'ساعات' : 'ساعة'}`;
  const d = Math.round(h / 24); return d === 1 ? 'البارح' : `منذ ${d} ${d <= 10 ? 'أيام' : 'يوم'}`;
}
const algiers = (iso, time = true) => { const t = ts(iso); if (isNaN(t)) return ''; const o = { timeZone: 'Africa/Algiers', day: 'numeric', month: 'short' }; if (time && !/^\d{4}-\d{2}-\d{2}$/.test(iso)) Object.assign(o, { hour: '2-digit', minute: '2-digit' }); return new Date(t).toLocaleString('ar-DZ', o); };
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const origUrl = (it) => it.platform === 'youtube' ? (it.short ? `https://www.youtube.com/shorts/${it.id}` : `https://www.youtube.com/watch?v=${it.id}`) : it.url;
const chanUrl = (it) => it.platform === 'youtube' && it.channelId ? `https://www.youtube.com/channel/${it.channelId}` : (it.platform === 'tiktok' && it.account ? `https://www.tiktok.com/${it.account.startsWith('@') ? it.account : '@' + it.account}` : it.platform === 'instagram' && it.account ? `https://www.instagram.com/${it.account.replace(/^@/, '')}/` : origUrl(it));
const isNew = (it) => S.since != null && ts(it.published) > S.since;
const hue = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.codePointAt(0)) % 360; return h; };

// v34: بلا خط من قوقل (Cairo كان ~85KB + طلبين لدومين آخر). نستعملو خطوط التيليفون العربية (CSS --f) باش الشاشة الأولى تبان فورا

// أي خطأ JS كي شاشة البداية مازالت: نوريو الخطأ وزر «إصلاح» (يمسح نسخة الفيد والكاش ويعاود) بدل ما تبقى الشاشة تدور للأبد
function splashFail(err) {
  try {
    const sp = $('#splash'); if (!sp || sp.classList.contains('hidden') || sp.classList.contains('out')) return;
    const m = String((err && err.message) || err || '').slice(0, 90);
    $('#splash-msg').textContent = 'صرات مشكلة في التطبيق. اضغط «إصلاح».'; $('#splash-time').textContent = m + ' · ' + APP_V;
    const rb = $('#splash-retry'); rb.textContent = 'إصلاح'; rb.classList.remove('hidden'); S._repair = true;
  } catch {}
}
window.addEventListener('error', (e) => { if (e && e.message && e.message !== 'Script error.') splashFail(e.error || e.message); });
window.addEventListener('unhandledrejection', (e) => splashFail(e && e.reason));
async function repairApp() {
  try { ['rilzat:snap', 'rilzat:settings', 'rilzat:seen', 'rilzat:lastVisit'].forEach((k) => localStorage.removeItem(k)); } catch {}
  try { if (window.caches) for (const k of await caches.keys()) await caches.delete(k); } catch {}
  try { if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch {}
  location.reload();
}

// ---------- أدوات ----------
const APP_V = 'v38';
// v32: تنبيه واضح كي يطيح النت ويرجع (الفيد المحفوظ يبقى يخدم)
window.addEventListener('offline', () => { try { toast('ما كاينش نت. تشوف النسخة المحفوظة'); } catch {} });
window.addEventListener('online', () => { try { toast('رجع النت ✓'); } catch {} });
// سبب الخطأ بالتفصيل في شاشة البداية: باش التصويرة تقولنا واش صرا بالضبط
function why(e) {
  if (!e) return 'سبب غير معروف';
  if (e.status) return 'HTTP ' + e.status;
  if (e.name === 'AbortError') return 'انتهى الوقت (السيرفر ما ردّش)';
  return ((e.name || 'Error') + ': ' + String(e.message || '')).slice(0, 110);
}
async function api(p, opt = {}, ms = 15000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(p, { ...opt, signal: ctl.signal }); if (r.ok && p !== '/seed.json' && !S.srvUp) { S.srvUp = true; setTimeout(qFlush, 300); } if (!r.ok) { const e = new Error(r.status); e.status = r.status; try { e.body = await r.json(); } catch {} throw e; } return await r.json(); } finally { clearTimeout(t); }
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2000); }
const ICON = {
  like: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.6 21H7"/></svg>',
  dislike: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 14V3h4v11zM17 14l-4 8a3 3 0 0 1-3-3v-4H4a2 2 0 0 1-2-2.3l1.4-8A2 2 0 0 1 5.4 3H17"/></svg>',
  cmt: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14 4l7 7-7 7v-4c-6 0-9 2-11 6 1-6 4-11 11-12z"/></svg>',
  fs: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5h3v14H7zM14 5h3v14h-3z"/></svg>',
};
$('#play-ico').outerHTML = ICON.play.replace('<svg ', '<svg id="play-ico" ');

// مفتاح التصويت: رابط خاص ?k=... يتخزن في الجهاز (voteKey) ويتنحى من الرابط
// المفتاح حروف لاتينية برك. الرابط كي يتنسخ من تطبيقات الدردشة (عربي/RTL) ممكن يجيب معاه حروف مخفية (U+200F، U+200B…)؛
// المتصفح يرفض رأس فيه حرف كيما هذا (TypeError في fetch) والفيد ما يجيش أبدا. ننظفوه كي يدخل وكي يتقرا.
const cleanKey = (k) => String(k || '').replace(/[^\x21-\x7E]/g, '');
(() => { try { const u = new URL(location.href); const k = cleanKey(u.searchParams.get('k')); if (u.searchParams.has('k')) { if (k) localStorage.setItem('voteKey', k); u.searchParams.delete('k'); history.replaceState(null, '', u.pathname + u.search + u.hash); } } catch {} })();
const storedKey = () => { try { const raw = localStorage.getItem('voteKey') || ''; const k = cleanKey(raw); if (k !== raw) { if (k) localStorage.setItem('voteKey', k); else localStorage.removeItem('voteKey'); } return k; } catch { return ''; } };
// الدخول: كوكي جلسة (كلمة السر) ولا المفتاح القديم. needKey = لازم نبعثو المفتاح في الرأس
const needKey = () => !!(S.meta && S.meta.votesNeedKey && !S.meta.authed);
// قراءة الفيد بالرابط الخاص: نبعثو المفتاح في الرأس (باش تبان فيديوهات البوت وتصويتاتك). بلا مفتاح = زائر
const feedOpt = () => { const k = needKey() ? storedKey() : ''; return k ? { headers: { 'x-vote-key': k } } : {}; };
const canWrite = () => !needKey() || !!storedKey();
function voteKey(ask = true) {
  if (!needKey()) return '';
  const k = storedKey();
  if (!k && ask) { if (S.meta.login) openLogin(); else { const x = cleanKey(prompt('دخّل مفتاح التصويت (مرة وحدة برك):')); if (x) { localStorage.setItem('voteKey', x); return x; } } }
  return k;
}
function openLogin(msg = '') {
  openSheet('الدخول', `<p class="note">${esc(msg || 'دخّل كلمة السر باش يتسجل التصويت والحفظ والإشارات في حسابك.')}</p>
    <form id="login-form" class="login" autocomplete="on">
      <input id="login-pass" type="password" name="password" autocomplete="current-password" placeholder="كلمة السر" maxlength="200" required dir="ltr" aria-label="كلمة السر">
      <button class="btn red" type="submit">دخول</button>
    </form><p id="login-err" class="note" role="alert"></p>`, 'login');
  setTimeout(() => { const i = $('#login-pass'); if (i) i.focus(); }, 50);
}
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'login-form') return; e.preventDefault();
  const pw = $('#login-pass').value; const err = $('#login-err');
  try {
    const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }), credentials: 'same-origin' });
    if (r.ok) { S.meta.authed = true; S.sigOff = false; closeSheet(); toast('دخلت ✓'); try { await loadFeeds(); renderAll(); } catch (e) { console.warn('[login] feed refresh failed', e && e.status); setTimeout(() => toast('دخلت، بصح الفيد ما تجددش. سكّر التطبيق وعاود حلّو'), 2100); } pullSaved(); return; }
    err.textContent = r.status === 429 ? 'محاولات بزاف، استنى شوية وعاود' : 'كلمة السر غالطة';
  } catch { err.textContent = 'ما قدرناش نوصلو للسيرفر'; }
});

async function postKey(path, body) {
  const k = voteKey(); if (needKey() && !k) { if (!S.meta.login) toast('هذا يحتاج الرابط الخاص (المفتاح)'); return null; }
  try { return await api(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(needKey() ? { 'x-vote-key': k } : {}) }, body: JSON.stringify(body) }); }
  catch (e) { if (e.status === 403) { localStorage.removeItem('voteKey'); clearSnap(); S.meta.authed = false; if (S.meta.login) openLogin('الدخول انتهى، دخّل كلمة السر.'); else toast('مفتاح التصويت غالط'); } else toast('ما تسجلش، عاود'); return null; }
}
// ---------- المحفوظات بين الأجهزة (F-30): السيرفر هو المرجع كي تكون داخل؛ بلا دخول تبقى في الجهاز برك ----------
function savedHeaders() { const need = needKey(); const k = storedKey(); if (need && !k) return null; return { 'content-type': 'application/json', ...(need ? { 'x-vote-key': k } : {}) }; }
async function savedRemote(body) {
  const h = savedHeaders(); if (!h) return null;
  try { const r = await api('/api/saved', body ? { method: 'POST', credentials: 'same-origin', headers: h, body: JSON.stringify(body) } : { credentials: 'same-origin', headers: h }); return r && Array.isArray(r.items) ? r.items : null; }
  catch (e) { if (e.status === 403 && S.meta) S.meta.authed = false; return null; }
}
async function pullSaved() { // دمج: لي في الجهاز وما راهش في السيرفر يطلع، ومن بعد قائمة السيرفر هي لي تبان
  if (!savedHeaders() || (needKey() && S.meta && S.meta.authed === false && !storedKey())) return;
  const local = S.saved.slice(); const items = await savedRemote(local.length ? { op: 'merge', items: local } : null);
  if (Array.isArray(items)) { S.saved = normSaved(items); LS.set('rilzat:saved', S.saved); $$('[data-act="save"]').forEach((b) => { const c = b.closest('[data-key]'); if (c) syncSaved(c.dataset.key); }); }
}
// ---------- v37: طابور الإشارات والتصويتات كي السيرفر راقد ----------
// السيرفر المجاني (Render) يرقد؛ ما نخلّوش المستعمل يستنى. الإشارة/التصويت تتحفظ في الجهاز (سقف 200، 7 أيام) وتتبعث بالترتيب كي يجاوب السيرفر.
const Q_KEY = 'rilzat:q', Q_MAX = 200, Q_TTL = 7 * 864e5, Q_PATHS = ['/api/signal', '/api/feedback'];
function qLoad() { const now = Date.now(); const q = LS.get(Q_KEY, []); return (Array.isArray(q) ? q : []).filter((x) => x && Q_PATHS.includes(x.p) && x.b && typeof x.b === 'object' && now - x.t < Q_TTL); }
function qSave(q) { if (q.length) LS.set(Q_KEY, q.slice(-Q_MAX)); else { try { localStorage.removeItem(Q_KEY); } catch {} } }
function qAdd(p, b) { let q = qLoad(); if (p === '/api/feedback') q = q.filter((x) => !(x.p === p && x.b.key === b.key && !x.b.reason && !b.reason)); q.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), p, b, t: Date.now() }); qSave(q); }
async function qFlush() {
  if (S._qf || !S.srvUp) return; S._qf = true;
  try {
    let q = qLoad();
    while (q.length) {
      const x = q[0]; const need = needKey(); const k = storedKey(); if (need && !k) break;
      let r; try { r = await fetch(x.p, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(need ? { 'x-vote-key': k } : {}) }, body: JSON.stringify(x.b) }); } catch { break; }
      if (r.status === 403 || r.status === 429 || r.status >= 500) break; // دخول منتهي ولا ضغط: نخلّوها للمرة الجاية
      // نشيلو العنصر لي تبعث بالذات (بمعرّف id)، ماشي أول عنصر: إذا المستعمل بدّل التصويت وهو يتبعث، الجديد يبقى ويتبعث من بعد
      const cur = qLoad(); const same = (y) => y.p === x.p && y.t === x.t && JSON.stringify(y.b) === JSON.stringify(x.b); const i = x.id ? cur.findIndex((y) => y.id === x.id) : cur.findIndex(same); if (i >= 0) cur.splice(i, 1); qSave(cur); q = cur;
    }
  } finally { S._qf = false; }
}
window.addEventListener('online', () => { setTimeout(qFlush, 500); });
// ---------- الإشارات الضمنية (وقت المشاهدة، تفويت، إكمال، حفظ، مشاركة) ----------
function signal(type, it, extra = {}) {
  if (!it || it.kind === 'news' || S.sigOff) return;
  const need = needKey(); const k = storedKey();
  if (need && !k) { S.sigDropped = (S.sigDropped || 0) + 1; return; } // بلا دخول ما نبعثوش (نحسبو برك)
  if (!S.srvUp) { qAdd('/api/signal', { key: it.key, type, ...extra }); return; } // v37: السيرفر راقد: نحفظوها في الجهاز وتتبعث كي يفيق
  S.sigSent = (S.sigSent || 0) + 1;
  fetch('/api/signal', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(need ? { 'x-vote-key': k } : {}) }, body: JSON.stringify({ key: it.key, type, ...extra }) })
    .then((r) => { if (r.ok) S.sigOk = (S.sigOk || 0) + 1; else if (r.status === 403) { S.sigOff = true; if (S.meta) S.meta.authed = false; } }).catch(() => {});
}
// ---------- v35: «شفتو» ما يرجعش ----------
// معرّف الفيديو الأصلي: نفس دالة السيرفر (lib/fresh.js canonId) باش رابطين/مصدرين لنفس الفيديو يكونو واحد
function cidOf(it) {
  if (!it) return ''; if (it.cid) return it.cid;
  const p = String(it.platform || ''), u = String(it.url || ''), id = String(it.id || ''); let m;
  if (p === 'youtube') { let v = /^[\w-]{6,20}$/.test(id) ? id : ''; if (!v) { m = (u || id).match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{6,20})/); v = m ? m[1] : ''; } return v ? 'youtube:' + v : String(it.key || ''); }
  if (p === 'tiktok') { m = (u || id).match(/\/video\/(\d{8,25})/) || (/^\d{8,25}$/.test(id) ? [0, id] : null); return m ? 'tiktok:' + m[1] : String(it.key || ''); }
  if (p === 'instagram') { m = (u || id).match(/instagram\.com\/(?:p|reel|reels|tv)\/([\w-]{5,40})/) || (/^[\w-]{5,40}$/.test(id) ? [0, id] : null); return m ? 'instagram:' + m[1] : String(it.key || ''); }
  if (p === 'facebook') { m = (u || id).match(/(?:\/reel\/|\/videos\/(?:[\w.-]+\/)?|[?&]v=)(\d{6,25})/) || (/^\d{6,25}$/.test(id) ? [0, id] : null); return m ? 'facebook:' + m[1] : String(it.key || ''); }
  return String(it.key || '');
}
// مخزن مضغوط في الجهاز: { معرّف: رقم اليوم }؛ سقف 2000 و45 يوم (الفيديوهات الأقدم ما بقاتش في الفيد). يبقى بعد إعادة التشغيل
const SEEN2_KEY = 'rilzat:seen2', SEEN2_MAX = 2000, SEEN2_DAYS = 45, SEEN_MS = 2000;
const dayNo = () => Math.floor(Date.now() / 864e5);
function loadSeen2() {
  const o = plainObj(LS.get(SEEN2_KEY, {})); const m = new Map(); const min = dayNo() - SEEN2_DAYS;
  for (const [k, d] of Object.entries(o)) if (typeof k === 'string' && k.length <= 200 && Number.isFinite(d) && d >= min) m.set(k, d);
  return m;
}
const SEEN2 = loadSeen2();
let seenT = null;
function saveSeen2() {
  clearTimeout(seenT); seenT = null;
  let es = [...SEEN2.entries()]; if (es.length > SEEN2_MAX) { es.sort((a, b) => b[1] - a[1]); es = es.slice(0, SEEN2_MAX); SEEN2.clear(); es.forEach(([k, d]) => SEEN2.set(k, d)); }
  LS.set(SEEN2_KEY, Object.fromEntries(es));
}
const isSeen = (it) => SEEN2.has(cidOf(it));
function markSeen(it) {
  if (!it || it.kind === 'news') return false; const c = cidOf(it); if (!c) return false;
  const fresh = !SEEN2.has(c); SEEN2.set(c, dayNo());
  if (S.watch && S.watch.it === it) S.watch.seen = true;
  if (fresh && !seenT) seenT = setTimeout(saveSeen2, 400);
  return fresh;
}
addEventListener('pagehide', () => { if (seenT) saveSeen2(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && seenT) saveSeen2(); });
function watchStart(it) { S.watch = { it, ms: 0, last: null, done: false, maxPct: 0, seen: LS.get('rilzat:seen', {}) }; clearTimeout(S.timers.seen); S.timers.seen = setTimeout(() => { if (S.watch && S.watch.it === it && !document.hidden) markSeen(it); }, SEEN_MS); }
function watchTick(playing, cur, dur) {
  const w = S.watch; if (!w) return; const now = performance.now();
  if (playing && w.last != null) w.ms += Math.min(1000, now - w.last);
  w.last = playing ? now : null;
  if (dur > 0) w.maxPct = Math.max(w.maxPct, cur / dur);
}
// مكافحة تضييع الوقت: كي تتفرّج 3 متشابهين متتاليين (أكثر من 5 ثواني كل واحد) نقترح مرة وحدة في الجلسة
function wasteCheck(it, ms) {
  if (!window.Waste || S._wasteShown || ms < 5000) return;
  S._hist = (S._hist || []).concat([it]).slice(-5);
  const why = Waste.check(S._hist); if (!why) return;
  S._wasteShown = true;
  const el = document.createElement('div'); el.className = 'waste'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'false'); el.setAttribute('aria-label', 'اقتراح'); el.setAttribute('aria-describedby', 'waste-msg');
  S._wasteFocus = document.activeElement;
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { el.querySelector('[data-act=waste-no]').click(); } });
  el.innerHTML = `<p id="waste-msg">${why === 'channel' ? 'شفت 3 فيديوهات متتالية من نفس الحساب.' : 'شفت 3 فيديوهات متتالية في نفس الموضوع.'} نبدّلو لحاجة مختلفة؟</p><div class="nrow"><button class="pill on save" data-act="waste-go">إيه، بدّل</button><button class="pill" data-act="waste-no">عادي، كمّل</button></div>`;
  document.body.appendChild(el);
  el.querySelector('[data-act=waste-go]').focus({ preventScroll: true });
}
function wasteClose() { document.querySelector('.waste')?.remove(); const f = S._wasteFocus; S._wasteFocus = null; if (f && f.focus && document.contains(f)) f.focus({ preventScroll: true }); }
function watchEnd(swiped = false) {
  const w = S.watch; if (!w) return; S.watch = null; clearTimeout(S.timers.seen);
  try { wasteCheck(w.it, w.ms); } catch {}
  if (swiped) markSeen(w.it); // سحب لفيديو آخر = فاتو
  const seen = !!(w.seen || swiped);
  if (w.done) return;
  if (w.ms < 3000) signal('skip', w.it, { ms: Math.round(w.ms), ...(seen ? { seen: true } : {}) });
  else signal('watch', w.it, { ms: Math.round(w.ms), pct: +w.maxPct.toFixed(3), seen: true });
}
function markComplete() {
  const w = S.watch; if (!w || w.done) return; w.done = true;
  const seen = LS.get('rilzat:seen', {}); const again = seen[w.it.key];
  markSeen(w.it); signal(again ? 'rewatch' : 'complete', w.it, { ms: Math.round(w.ms), pct: 1, seen: true });
  seen[w.it.key] = Date.now(); const ks = Object.keys(seen); if (ks.length > 600) delete seen[ks[0]]; LS.set('rilzat:seen', seen);
}
// v38: الخروج: نوقفو ونحفظو البلاصة. الرجوع: يكمّل وحدو كيما التيك توك (غير إذا كان يخدم قبل)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { let st = -1; try { st = S.active ? S.active.p.getPlayerState() : -1; } catch {} S._wasPlaying = st === 1 || st === 3; pauseActive(); saveResume(); return; }
  if (S._wasPlaying && S.tab === 'videos' && S.active && !S.sheet) { try { S.active.p.playVideo(); } catch {} } S._wasPlaying = false;
});
addEventListener('pagehide', () => saveResume());
const RESUME_KEY = 'rilzat:resume', RESUME_MAX = 3 * 3600e3;
function saveResume() {
  try {
    const it = S.tab === 'videos' && S.idx >= 0 ? S.list[S.idx] : null; if (!it) return;
    let t = 0; try { if (S.active && S.active.vid === it.id) t = Math.floor(S.active.p.getCurrentTime() || 0); } catch {}
    localStorage.setItem(RESUME_KEY, JSON.stringify({ key: it.key, t, ts: Date.now(), item: it }));
  } catch {}
}
// فتح التطبيق من جديد (PWA) في أقل من 3 سوايع: نرجعو لنفس الفيديو (حتى كان «مشوف»، ماشي تكرار: هو لي كان يتفرج فيه)
function loadResume(now = Date.now()) {
  const o = LS.get(RESUME_KEY, null);
  if (!o || typeof o.key !== 'string' || !(now - o.ts < RESUME_MAX) || o.ts > now + 6e4) return null;
  const item = o.item && typeof o.item === 'object' && o.item.key === o.key && o.item.kind === 'video' ? o.item : null;
  if (item && item.verifiedBy === 'bot' && !storedKey() && !(S.meta && S.meta.authed)) return null; // فيديو خاص بالمفتاح والمفتاح تنحى: لا
  return { key: o.key, t: Math.max(0, Math.min(36000, +o.t || 0)), item };
}

// صورة بديلة كي تفشل المصغّرة (بلا onerror inline باش يقبلها CSP)
document.addEventListener('error', (e) => { const t = e.target; if (!t || t.tagName !== 'IMG') return; if (t.dataset.fall && t.src !== t.dataset.fall && t.src !== t.dataset.fall2) t.src = t.dataset.fall; else if (t.dataset.fall2 && t.src !== t.dataset.fall2) t.src = t.dataset.fall2; }, true);

// ---------- البداية: نفيقو السرفر ----------
async function boot() {
  if (S.resume === undefined) { S.resume = loadResume(); S.resumeAt = S.resume && S.resume.t > 2 ? S.resume : null; } // v38: نرجعو لنفس الفيديو ونفس الثانية
  const t0 = Date.now(); const msg = $('#splash-msg'), tm = $('#splash-time'), rb = $('#splash-retry');
  rb.classList.add('hidden'); rb.textContent = 'عاود'; S._repair = false; msg.textContent = 'نحضّرو الفيد…';
  // v37: ما كاينش عد تنازلي ولا «السيرفر يفيق». هذي الشاشة آخر حل (جهاز بلا فيد محفوظ ولا لقطة)؛ العادة الفيد يبان فورا من الجهاز ولا من /seed.json
  const tick = setInterval(() => { if (S._repair) return; const s = Math.round((Date.now() - t0) / 1000); if (s >= 6) msg.textContent = 'نجيبو لك الفيد، لحظة…'; }, 1000);
  ytApi();
  const snap = loadSnap(); // آخر فيد ناجح محفوظ في الجهاز: كي السيرفر راقد (Render المجاني) نبانو الفيد القديم فورا ونجددو كي يفيق
  const metaP = fetchMeta(t0); metaP.catch(() => {});
  // v34 (stale-while-revalidate): كاين فيد محفوظ؟ نرسموه فورا بلا ما نستنو السيرفر، ونجددو في الخلفية. إذا كان تالف نمسحوه ونستنو السيرفر عادي
  if (snap) {
    if (paintSnap(snap, metaP)) { clearInterval(tick); return refreshAfterSnap(metaP); }
    clearSnap(); S.meta = null; S.items.videos = []; S.items.news = [];
  }
  // v37: ما كانش فيد محفوظ (أول مرة، ولا تمسح ولا كملتو كلشي): لقطة عامة (/seed.json) من كاش الجهاز، فورا. السيرفر يفيق في الخلفية
  const seed = await loadSeed();
  if (seed && paintSnap(seed, metaP)) { clearInterval(tick); return refreshAfterSnap(metaP); }
  const first = await metaP.then((m) => ({ m }), (e) => ({ e }));
  if (first.e) { clearInterval(tick); msg.textContent = 'ما قدرناش نوصلو للسيرفر. شوف الانترنت وعاود.'; tm.textContent = why(first.e) + ' · ' + APP_V; rb.classList.remove('hidden'); return; }
  S.meta = first.m;
  S.meta.domains.forEach(([k, n]) => (DOM_AR[k] = n));
  try { await loadFeeds(t0); }
  catch (e) { clearInterval(tick); msg.textContent = 'السيرفر فاق بصح ما جاش الفيد. عاود.'; tm.textContent = why(e) + ' · ' + APP_V; rb.classList.remove('hidden'); return; }
  clearInterval(tick);
  const prev = LS.get('rilzat:lastVisit', null); S.since = prev ? Date.parse(prev) : null; LS.set('rilzat:lastVisit', new Date().toISOString());
  renderAll();
  pullSaved();
  $('#splash').classList.add('out'); setTimeout(() => $('#splash').classList.add('hidden'), 400);
  saveSnap(); // بعد ما رسم الفيد بنجاح فقط: نسخة تخرّب الرسم ما تتحفظش
}
$('#splash-retry').addEventListener('click', () => { if (S._repair) { S._repair = false; repairApp(); } else boot(); });

// ---------- فتح فوري من آخر فيد محفوظ (cold start) ----------
const SNAP_KEY = 'rilzat:snap', SNAP_MAX_AGE = 7 * 864e5, SNAP_MAX_CHARS = 1.5e6, SNAP_WAIT_MS = 2500;
const snapMode = () => (S.meta && S.meta.authed ? 'session' : storedKey() ? 'key' : 'anon');
const META_KEY = 'rilzat:meta', SEED_MAX_AGE = 30 * 864e5;
function saveSnap() {
  try {
    if (S.meta && Array.isArray(S.meta.domains)) localStorage.setItem(META_KEY, JSON.stringify({ mode: snapMode(), meta: S.meta })); // v37: نتفكرو الحالة (دخول/مفتاح) حتى كي ما يبقاش فيد محفوظ
    if (!S.meta || !Array.isArray(S.meta.domains) || !S.items.videos.length) return;
    const vids = S.items.videos.filter((x) => !isSeen(x)); if (!vids.length) { localStorage.removeItem(SNAP_KEY); return; } // v35: المشوفين ما يتحفظوش في الفيد المحفوظ
    const j = JSON.stringify({ ts: Date.now(), mode: snapMode(), meta: S.meta, videos: vids, news: S.items.news });
    if (j.length <= SNAP_MAX_CHARS) localStorage.setItem(SNAP_KEY, j); else localStorage.removeItem(SNAP_KEY);
  } catch {}
}
const clearSnap = () => { try { localStorage.removeItem(SNAP_KEY); } catch {} };
function loadSnap(now = Date.now()) {
  const o = LS.get(SNAP_KEY, null);
  if (!o || typeof o !== 'object' || !o.meta || !Array.isArray(o.meta.domains) || !Array.isArray(o.videos) || !o.videos.length || !Array.isArray(o.news)) return null;
  if (!(now - o.ts < SNAP_MAX_AGE) || o.ts > now + 6e4) return null; // قديم بزاف ولا تاريخ مستقبلي
  if (o.mode === 'key' && !storedKey()) return null; // حذفنا المفتاح من الجهاز: ما نبانوش فيد خاص قديم
  o.videos = o.videos.filter((x) => !isSeen(x)); if (!o.videos.length) return null; // v35: نسخة قديمة فيها مشوفين: نشيلوهم، وإذا ما بقا والو نستنو السيرفر
  return o;
}
async function fetchMeta(t0) {
  let wait = 1500;
  while (true) {
    try { return await api('/api/meta', {}, 20000); }
    catch (e) { if (Date.now() - t0 > 100000) throw e; await new Promise((r) => setTimeout(r, wait)); wait = Math.min(6000, wait * 1.5); }
  }
}
// لقطة عامة من السيرفر (service worker يحفظها في الجهاز ويجددها كل ما يفتح التطبيق وهو صاحي). عامة برك: بلا فيديوهات خاصة ولا مفتاح
async function loadSeed() {
  let o; try { o = await api('/seed.json', {}, 2500); } catch { return null; }
  if (!o || typeof o !== 'object' || !o.meta || !Array.isArray(o.meta.domains) || !Array.isArray(o.videos)) return null;
  const at = Date.parse(o.at); if (!(Date.now() - at < SEED_MAX_AGE)) return null;
  const videos = o.videos.filter((x) => x && typeof x === 'object' && x.key && x.kind === 'video' && !isSeen(x));
  if (!videos.length) return null;
  const news = Array.isArray(o.news) ? o.news.filter((x) => x && x.key) : [];
  let meta = o.meta; const sv = LS.get(META_KEY, null); // آخر حالة معروفة في الجهاز (دخول بكلمة سر ولا مفتاح) باش التصويت ما يطلبش دخول من جديد
  if (sv && sv.meta && Array.isArray(sv.meta.domains) && (sv.mode !== 'key' || storedKey())) meta = { ...o.meta, ...sv.meta };
  return { meta, videos, news, seed: true };
}
function wakeChip(on, text) { const c = $('#wake-chip'); if (!c) return; if (text) c.textContent = text; c.classList.toggle('hidden', !on); }
function paintSnap(snap, metaP) {
  try {
    S.meta = snap.meta; S.meta.domains.forEach(([k, n]) => (DOM_AR[k] = n));
    S.items.videos = snap.videos; S.items.news = snap.news;
    const prev = LS.get('rilzat:lastVisit', null); S.since = prev ? Date.parse(prev) : null; LS.set('rilzat:lastVisit', new Date().toISOString());
    renderAll();
  } catch (e) { return false; }
  $('#splash').classList.add('out'); setTimeout(() => $('#splash').classList.add('hidden'), 400);
  // v37: مؤشر صغير ما يحبسش (ماشي شاشة كاملة، ولا عد تنازلي) غير إذا السيرفر ما جاوبش في SNAP_WAIT_MS (راقد في Render المجاني)؛ السيرفر الصاحي ما يزعجش المستعمل
  let done = false; if (metaP) metaP.then(() => { done = true; wakeChip(false); }, () => { done = true; });
  setTimeout(() => { if (!done) wakeChip(true, 'يتجدد…'); }, SNAP_WAIT_MS);
  return true;
}
// v37: السيرفر ما جاوبش (ولا الفيد ما جاش): نعاودو من بعد 30 ثانية (6 مرات برك)، والمستعمل يتفرج في المحفوظ
function retryRefresh() { S._rt = (S._rt || 0) + 1; if (S._rt > 6) return; setTimeout(() => { if (!document.hidden) { const p = fetchMeta(Date.now()); p.catch(() => {}); refreshAfterSnap(p); } else retryRefresh(); }, 30000); }
async function refreshAfterSnap(metaP) {
  let meta; try { meta = await metaP; } catch { wakeChip(false); toast('ما قدرناش نوصلو للسيرفر، هذا الفيد القديم'); return retryRefresh(); }
  S.meta = meta; S.meta.domains.forEach(([k, n]) => (DOM_AR[k] = n));
  await qFlush(); // v37: التصويتات/الإشارات لي تحفظت والسيرفر راقد تتبعث قبل الفيد، باش الفيد الجديد يجي بيها (لايك ما يتمسحش)
  const old = { videos: S.items.videos, news: S.items.news };
  try { await loadFeeds(Date.now()); } catch { S.items.videos = old.videos; S.items.news = old.news; toast('السيرفر فاق بصح ما جاش الفيد الجديد، هذا القديم'); return retryRefresh(); }
  pullSaved();
  const untouched = S.idx <= 0 && !S.sheet && (!S.watch || S.watch.ms < 2000);
  if (untouched && S.tab === 'videos' && S.idx === 0 && filtered('videos')[0] && S.list[0] && filtered('videos')[0].key === S.list[0].key) { replaceTail(filtered('videos').slice(1)); saveSnap(); return; } // نفس الفيديو الأول: ما نقطعوش التشغيل
  if (untouched) { renderAll(); saveSnap(); toast('تحدّث الفيد'); return; }
  // المستعمل بدا يتفرج: ما نقطعوش عليه. العناصر القديمة نخليوها في آخر القائمة باش التصويت يلقاها، والجديد يبان في الفتحة الجاية
  // v35: لي في القائمة دركا (باش التصويت يلقاه) برك نخلّيوه؛ ما نرجعوش فيديوهات قديمة شالها السيرفر (فلاتر)
  const ks = new Set(S.items.videos.map((x) => x.key)); const inList = new Set(S.list.map((x) => x.key)); S.items.videos = S.items.videos.concat(old.videos.filter((x) => !ks.has(x.key) && inList.has(x.key)));
  saveSnap();
  if (S.tab === 'videos' && S.idx >= 0 && S.list[S.idx]) { const cur = S.list[S.idx].key; replaceTail(filtered('videos').filter((x) => x.key !== cur)); updateEnd(); toast('جاو فيديوهات جداد، تبان بعد هذا'); return; }
  if (S.tab === 'videos' && S._end) { renderAll(); return; }
  toast('الفيد تحدّث، يبان في الفتحة الجاية');
}

// الفيد بعد ما يفيق السيرفر (Render المجاني): أول طلبات تقدر تطيح ولا تبطى (السيرفر قاعد يجدد الفيديوهات). نعاودو حتى 4 مرات (~2 دقايق) بدل ما نوقفو من أول فشل.
// الأخبار وحدها ما توقفش الفيد: إذا طاحت نخليو القديمة وتتجدد وحدها كل 10 دقايق.
const retryable = (e) => !e || !e.status || e.status >= 500 || e.status === 429;
async function loadFeeds(t0 = Date.now(), tries = 4) {
  let wait = 2000, last = null;
  for (let i = 0; i < tries; i++) {
    const [v, n] = await Promise.allSettled([api('/api/feed?tab=videos', feedOpt(), 45000), api('/api/feed?tab=news', feedOpt(), 45000)]);
    if (v.status === 'fulfilled' && Array.isArray(v.value)) {
      S.items.videos = v.value;
      if (n.status === 'fulfilled' && Array.isArray(n.value)) S.items.news = n.value; else setTimeout(() => toast('الأخبار ما جاتش درك، تتجدد وحدها'), 2200);
      return;
    }
    last = v.status === 'rejected' ? v.reason : new Error('bad feed');
    if (last && !last.status && last.name === 'TypeError' && /header/i.test(String(last.message)) && storedKey()) { try { localStorage.removeItem('voteKey'); } catch {} toast('المفتاح المحفوظ فيه مشكل، تنحى. حل الرابط الخاص مرة أخرى'); continue; }
    if (!retryable(last) || i === tries - 1 || Date.now() - t0 > 120000) break;
    const m = $('#splash-msg'); if (m && !$('#splash').classList.contains('hidden')) m.textContent = 'السيرفر فاق، نجيبو الفيد…';
    await new Promise((r) => setTimeout(r, wait)); wait = Math.min(8000, wait * 2);
  }
  throw last || new Error('feed');
}
// فلتر الموضوع (F-31): نضغط على موضوع (من «علاش هذا؟» ولا من خريطة المواضيع) يبقاو غير العناصر لي فيها هاذ الموضوع. للجلسة برك.
const topicOk = (i) => !S.topic || (i.entities || []).some((e) => e.k === S.topic.k);
// فيديوهات يوتيوب ما تتشغلش مضمّنة (خطأ 100/101/150): نذكروها في الجهاز 14 يوم ونخبّوها من الفيد
const BAD_KEY = 'rilzat:bad', BAD_TTL = 14 * 864e5;
function badIds() {
  try { const o = JSON.parse(localStorage.getItem(BAD_KEY) || '{}'); const now = Date.now(); const out = {}; for (const [k, t] of Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {})) if (typeof t === 'number' && now - t < BAD_TTL) out[k] = t; return out; } catch { return {}; }
}
function markBad(id) {
  if (typeof id !== 'string' || !/^[\w-]{6,20}$/.test(id)) return;
  try { const o = badIds(); o[id] = Date.now(); const ks = Object.keys(o).sort((a, b) => o[b] - o[a]).slice(0, 80); localStorage.setItem(BAD_KEY, JSON.stringify(Object.fromEntries(ks.map((k) => [k, o[k]])))); } catch {}
}
// v35: الفيديوهات لي شافها المستعمل ما ترجعش (إلا لي فتحها بيدو من المحفوظات: S.pin). ignoreSeen: باش نعرفو واش القائمة خاوية «كلشي مشوف» ولا «ما كاينش»
function filtered(tab = S.tab, ignoreSeen = false) {
  const bad = tab === 'videos' ? badIds() : {}; const rk = tab === 'videos' && S.resume ? S.resume.key : null;
  const out = S.items[tab].filter((i) => (S.domain === 'all' || i.domain === S.domain) && topicOk(i) && !(i.platform === 'youtube' && bad[i.id]) && (tab !== 'videos' || ignoreSeen || i.key === S.pin || i.key === rk || !isSeen(i)));
  if (rk) { const j = out.findIndex((x) => x.key === rk); if (j > 0) out.unshift(out.splice(j, 1)[0]); else if (j < 0 && S.resume.item && S.domain === 'all' && !S.topic) out.unshift(S.resume.item); } // v38: الفيديو لي خرج منو يبان الأول (حتى كان الفيد الجديد ما فيهش: مشوف)
  return out;
}
function setTopic(t) {
  S.topic = t && t.k ? { k: String(t.k).slice(0, 40), label: String(t.label || t.k).slice(0, 60) } : null;
  closeSheet(); updateBadges();
  if (S.tab === 'videos') { watchEnd(); renderFeed(); } else { renderNews(); S._domainDirty = true; }
  if (S.topic) toast(`غير «${S.topic.label}»: ${filtered().length} عنصر`);
}

function renderAll() {
  updateBadges();
  if (S.tab === 'videos') renderFeed(); else renderNews();
}
function updateBadges() {
  const nv = S.items.videos.filter(isNew).length, nn = S.items.news.filter(isNew).length;
  $('#new-videos').classList.toggle('hidden', !nv); $('#new-news').classList.toggle('hidden', !nn);
  const b = $('#bell-n'); b.textContent = nv + nn > 99 ? '99+' : nv + nn; b.classList.toggle('hidden', !(nv + nn));
  const pill = $('#domain-pill');
  const parts = [];
  if (S.domain !== 'all') parts.push(`<span>${esc(DOM_AR[S.domain] || S.domain)}</span><button data-act="clear-domain" aria-label="نحّي الفلتر">✕</button>`);
  if (S.topic) parts.push(`<span>موضوع: ${esc(S.topic.label)}</span><button data-act="clear-topic" aria-label="نحّي فلتر الموضوع">✕</button>`);
  if (parts.length) { pill.innerHTML = parts.join(' '); pill.classList.remove('hidden'); } else pill.classList.add('hidden');
}

// ---------- الهاشتاغات ----------
const STOP = new Set('the a an and or of to in on for with your you is are how what why this that from into my our we it be at as by not no do does can will just get have has about more most when who all out up was were they their them than then here there one new top best video shorts short live part full'.split(' '));
function hashtags(it) {
  const out = []; if (DOM_AR[it.domain]) out.push('#' + DOM_AR[it.domain].replace(/\s+/g, '_'));
  const words = (it.title || '').toLowerCase().replace(/#\S+/g, ' ').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w));
  for (const w of words) { if (out.length >= 3) break; const t = '#' + w; if (!out.includes(t)) out.push(t); }
  return out;
}

// جمل عامة ما تفيدش («جديد من حساب تتبعو»…): نخبّيوها بدل ما نعرضوها. الجملة المفصّلة (عجبك من قبل، وضع…) تبقى.
const GENERIC_REASON = /^(جديد من حساب تتبعو|من الحسابات لي تتبعهم|مرتبط بأهدافك التجارية|مرتبط بالمجالات لي تحبها)/;
const reasonTxt = (r) => (r && !GENERIC_REASON.test(String(r)) ? ' ' + esc(r) : '');

// v36: Instagram/Facebook (فيديوهات تحقق منها البوت بنفسو): بوستر احتياطي وراء الـiframe (يبان إذا الـembed ما خدمش) + رابط «حلّو في التطبيق»
const metaOk = (it) => (it.platform === 'instagram' || it.platform === 'facebook') && /^https:\/\/www\.(instagram|facebook)\.com\//.test(it.url || '');
const metaOpen = (it) => (metaOk(it) ? `<a class="pill sf-open" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">حلّو في التطبيق ↗</a>` : '');
const metaPoster = (it) => (metaOk(it) ? `<div class="sfall ${it.platform}" aria-hidden="true"><b>${esc(PLAT[it.platform])}</b><span class="sf-ch">${esc(it.channel || it.account || '')}</span><span class="sf-t">${esc(it.title || '')}</span>${it.older ? '<span class="sf-old">أقدم من 14 يوم</span>' : ''}</div>` : '');

// ---------- الفيد ----------
// v38: بوستر الفيديو القصير بـwebp (1080x1920، ~45% أخف من jpg). كي يفشل: oar2.jpg ثم hqdefault.jpg
const posterUrl = (x) => (x.short ? `https://i.ytimg.com/vi_webp/${x.id}/oar2.webp` : `https://i.ytimg.com/vi/${x.id}/hqdefault.jpg`);
function slideHTML(it, i) {
  const yt = it.platform === 'youtube'; const st = it.stats || {};
  const thumb = yt ? posterUrl(it) : '';
  const fall = yt ? (it.short ? `https://i.ytimg.com/vi/${it.id}/oar2.jpg` : '') : ''; const fall2 = yt ? `https://i.ytimg.com/vi/${it.id}/hqdefault.jpg` : '';
  const chan = it.channel || it.account || PLAT[it.platform] || '';
  const saved = S.saved.some((x) => x.key === it.key);
  const likes = num(st.likes), cmts = num(st.comments), views = num(st.views);
  const ar = capMode(it) === 'ar';
  const dom = DOM_AR[it.domain] || '';
  // v34: البوستر (صورة صغيرة) يتحمّل غير للبطاقة الحالية والجايين (loadNear)، الخلفية المشوّشة غير للفيديوهات الطويلة
  return `<section class="slide ${it.short || !yt ? 'short' : 'long'}" data-i="${i}" data-key="${esc(it.key)}" data-h="1">
  ${thumb ? `${it.short ? '' : '<div class="bg"></div>'}<img class="thumb" decoding="async" loading="lazy" data-src="${thumb}" data-fall="${fall || fall2}"${fall ? ` data-fall2="${fall2}"` : ''} alt="">` : `<div class="bg skel"></div>`}
  ${metaPoster(it)}
  ${!yt ? '<div class="emb"></div><div class="swc"><button class="pill swc-go" data-act="emb-go" aria-label="فعّل لمس الفيديو">▶ اضغط باش تتحكم في الفيديو</button><span class="swc-hint">اسحب للفيديو الجاي</span></div><div class="swb t" aria-hidden="true"></div><div class="swb b" aria-hidden="true"></div>' : ''}
  ${metaOpen(it)}
  <div class="shade"></div>
  <div class="hold" aria-hidden="true"></div>
  <div class="bigplay">${ICON.play}</div>
  <aside class="rail">
    ${yt ? `<button class="rb tr ${ar ? '' : 'off'}" data-act="tr" aria-label="ترجمة فورية للعربية" aria-pressed="${ar}"><span class="c"><b>ع</b></span><span>ترجمة</span></button>` : ''}
    <button class="rb like ${it.myVote === 'like' ? 'on' : ''}" data-act="like" aria-label="عجبني" aria-pressed="${it.myVote === 'like'}"><span class="c">${ICON.like}</span><span>${likes || ''}</span></button>
    <button class="rb dislike ${it.myVote === 'dislike' ? 'on' : ''}" data-act="dislike" aria-label="ماعجبنيش" aria-pressed="${it.myVote === 'dislike'}"><span class="c">${ICON.dislike}</span><span></span></button>
    <button class="rb cmt" data-act="comments" aria-label="التعليقات"><span class="c">${ICON.cmt}</span><span>${cmts || ''}</span></button>
    <button class="rb save ${saved ? 'on' : ''}" data-act="save" aria-label="حفظ" aria-pressed="${!!saved}"><span class="c">${ICON.save}</span><span></span></button>
    <button class="rb share" data-act="share" aria-label="مشاركة"><span class="c">${ICON.share}</span><span></span></button>
  </aside>
  <div class="info">
    <a class="chan" href="${esc(chanUrl(it))}" target="_blank" rel="noopener" aria-label="قناة ${esc(chan)}"><span class="nm" dir="auto">${esc(chan)}</span>${isNew(it) ? '<span class="newb">جديد</span>' : ''}</a>
    <a class="title" dir="auto" href="${esc(origUrl(it))}" target="_blank" rel="noopener">${esc(it.title)}</a>
    ${(it.labels || []).map((l) => `<div class="warn">⚠ ${esc(l.text)}</div>`).join('')}
    ${it.why ? `<div class="usef">علاش يفيدك: ${esc(it.why)}</div>` : it.whyAuto ? `<div class="usef auto" dir="auto">من وصف الفيديو: ${esc(it.whyAuto)}</div>` : ''}
    <div class="metal">${dom ? `<button class="dchip" data-act="why" aria-label="ليش جبتلي هذا؟ (${esc(dom)})">${esc(dom)}</button>` : '<button class="dchip" data-act="why">ليش هذا؟</button>'}<span title="${esc(algiers(it.published))} (الجزائر)">${esc(ago(it.published))}</span>${views ? `<span class="views">${views} مشاهدة</span>` : ''}${!yt ? `<span>${PLAT[it.platform] || ''}${it.metrics === 'none' ? ' · بلا قياس إكمال' : ''}${it.verifiedBy === 'bot' ? ' · 🤖 اختارها البوت' : ''}</span>` : ''}</div>
  </div>
  ${yt ? `<div class="ctrl">
    <span class="time">0:00${it.duration ? ' / ' + clock(it.duration) : ''}</span>
    <div class="prog" data-act="seek" role="slider" aria-label="التقدم"><i><b></b></i></div>
    <button class="cb spd" data-act="speed" aria-label="السرعة">${S.rate}x</button>
    <button class="cb cc ${capMode(it) !== 'off' ? 'on' : ''}" data-act="cc" aria-label="الترجمة" aria-pressed="${capMode(it) !== 'off'}">CC</button>
    <button class="cb" data-act="fs" aria-label="شاشة كاملة">${ICON.fs}</button>
  </div>` : ''}
</section>`;
}
// v34: كل بطاقة بعيدة = قشرة فارغة (section برك). قبل كانت ~110 بطاقة كاملة (SVG، أزرار، نصوص) تترسم مرة وحدة: ثقيل على التيليفون
const slideShell = (it, i) => `<section class="slide ${it.short || it.platform !== 'youtube' ? 'short' : 'long'}" data-i="${i}" data-key="${esc(it.key)}"></section>`;
const HYD_BACK = 1, HYD_AHEAD = 2, KEEP = 4;
function hydrate(i) {
  const el = slideEl(i), it = S.list[i]; if (!el || !it || el.dataset.h) return el;
  const t = document.createElement('template'); t.innerHTML = slideHTML(it, i);
  const full = t.content.firstElementChild; el.replaceChildren(...full.childNodes); el.dataset.h = '1';
  return el;
}
function dehydrateFar(c) { // نخفّفو الـDOM: البطاقات البعيدة ترجع قشرة
  $$('#slides .slide[data-h]').forEach((el) => { const i = +el.dataset.i; if (Math.abs(i - c) > KEEP && i !== S.idx) { el.replaceChildren(); delete el.dataset.h; el.classList.remove('playing', 'paused', 'tt-i'); } });
}
function replaceTail(tail) { // نبدّلو غير البطاقات لي بعد الحالية
  const box = $('#slides'); S.list = S.list.slice(0, S.idx + 1).concat(tail);
  $$('.slide', box).forEach((el) => { if (+el.dataset.i > S.idx) el.remove(); });
  box.insertAdjacentHTML('beforeend', tail.map((it, j) => slideShell(it, S.idx + 1 + j)).join(''));
  loadNear(S.idx); preloadNext();
}
function renderFeed(keepIdx = false) {
  const feed = $('#feed'), box = $('#slides'); S.list = filtered('videos'); S._end = false; S.watch && watchEnd();
  S.players.forEach((P) => P.wrap.classList.add('hide'));
  if (!S.list.length) {
    pauseActive(); S.idx = -1; S.active = null; clearInterval(S.timers.prog); clearInterval(S.timers.stats);
    if (filtered('videos', true).length) { box.innerHTML = ''; updateEnd(); feed.scrollTop = 0; S._end = true; return; } // كلشي مشوف: بطاقة النهاية، ماشي «ما كاينش»
    updateEnd(); box.innerHTML = `<section class="slide"><div class="empty">${S.topic ? `ما كاين حتى فيديو على «${esc(S.topic.label)}» دركا.<br><button class="pill" data-act="clear-topic">بيّن كلش</button>` : 'ما كاين حتى فيديو هنا دركا.<br>بدّل المجال ولا عاود من بعد.'}</div></section>`; return;
  }
  box.innerHTML = S.list.map(slideShell).join('');
  updateEnd();
  setVH();
  const target = keepIdx ? Math.min(S.idx, S.list.length - 1) : 0;
  S.idx = -1; S.active = null;
  feed.scrollTop = target * feed.clientHeight; loadNear(target);
  requestAnimationFrame(() => activate(target));
}
// v35: بطاقة النهاية: تبان بعد آخر فيديو جديد (ولا وحدها كي كلشي مشوف). ما كاين تعبئة مزيفة: الزر يجيب الجديد الحقيقي من السيرفر برك
const END_TXT = { t: 'شفت الجديد كامل', all: 'كي يطلعو فيديوهات جداد تلقاهم هنا.', dom: 'في هذا المجال. بدّل المجال ولا استنى الجديد.' };
function updateEnd() {
  const e = $('#endcard'); if (!e) return;
  const show = S.tab === 'videos' && filtered('videos', true).length > 0;
  e.classList.toggle('hidden', !show);
  if (show) { $('#end-t').textContent = END_TXT.t; $('#end-p').textContent = S.domain === 'all' ? END_TXT.all : END_TXT.dom; }
}
const maxIdx = () => S.list.length - 1 + ($('#endcard') && !$('#endcard').classList.contains('hidden') ? 1 : 0);
function onEndCard() { // وصل لبطاقة النهاية: نوقفو الفيديو الأخير ونحسبوه مشوف
  if (S._end) return; S._end = true;
  watchEnd(true); pauseActive(); S.players.forEach((P) => P.wrap.classList.add('hide')); S.idx = -1; S.active = null; clearInterval(S.timers.prog); clearInterval(S.timers.stats);
  const last = S.list[S.list.length - 1]; if (last) markSeen(last); saveSeen2();
}
async function endRefresh(btn) {
  if (btn) btn.disabled = true;
  try { await loadFeeds(Date.now(), 1); } catch { toast('ما قدرناش نجيبو الجديد، عاود'); if (btn) btn.disabled = false; return; }
  if (btn) btn.disabled = false;
  if (!filtered('videos').length) { toast('ما كاينش جديد دركا'); return; }
  S._end = false; renderFeed(); saveSnap();
}
// نحدّث الفيديوهات الجاية بعد التصويت بلا ما نمسّو لي فات
async function refreshUpcoming() {
  try {
    const fresh = await api('/api/feed?tab=videos', feedOpt(), 15000); if (!Array.isArray(fresh)) return;
    const byKey = new Map(fresh.map((x) => [x.key, x]));
    S.items.videos = S.items.videos.map((x) => byKey.get(x.key) ? { ...byKey.get(x.key), myVote: byKey.get(x.key).myVote } : x);
    if (S.tab !== 'videos' || S.idx < 0) return;
    const head = S.list.slice(0, S.idx + 1); const seen = new Set(head.map((x) => x.key));
    const tail = fresh.filter((x) => !seen.has(x.key) && !isSeen(x) && (S.domain === 'all' || x.domain === S.domain) && topicOk(x));
    // نزيدو الفيديوهات لي ماهيش في الترتيب الجديد (مخبية) لا
    replaceTail(tail); updateEnd(); // قشور خفيفة، loadNear(S.idx); preloadNext(); داخلها
  } catch {}
}
function setVH() { const h = $('#feed').clientHeight || innerHeight; document.documentElement.style.setProperty('--vh', h + 'px'); }
addEventListener('resize', () => { setVH(); if (S.active && S.idx >= 0) placeWrap(S.active, S.idx); if (S.tab === 'videos' && S.idx >= 0) $('#feed').scrollTop = S.idx * $('#feed').clientHeight; });

// السلايد النشطة: نحسبوها من السكرول
let scT = null, nearC = -1;
// v38: loadNear غير كي تتبدل البطاقة (قبل: مع كل حدث سكرول = بحث في الـDOM عشرات المرات في السحبة). وscrollend يشغّل في الحين بلا ما نستناو 90ms
function settle() { const f = $('#feed'); const i = Math.round(f.scrollTop / f.clientHeight); if (i >= S.list.length && S.list.length && maxIdx() >= i) { onEndCard(); return; } if (S._end && i < S.list.length) S._end = false; if (i !== S.idx) activate(i); }
$('#feed').addEventListener('scroll', () => {
  { const f = $('#feed'); const c = Math.round(f.scrollTop / (f.clientHeight || 1)); if (c !== nearC) { nearC = c; loadNear(c); } }
  clearTimeout(scT);
  scT = setTimeout(settle, 90);
}, { passive: true });
$('#feed').addEventListener('scrollend', () => { clearTimeout(scT); settle(); }, { passive: true });
const slideEl = (i) => $(`#feed .slide[data-i="${i}"]`);
// v31: الصور كانت تتحمّل غير للبطاقة الحالية ±3. v34: البطاقة الكاملة (hydrate) للحالية −1/+2 برك، البوستر يتحمّل لها، والبقية قشور فارغة
function loadNear(c) {
  if (!(c >= 0)) return;
  for (let i = Math.max(0, c - HYD_BACK); i <= c + HYD_AHEAD; i++) {
    const el = hydrate(i); const im = el && $('img.thumb[data-src]', el); if (!im) continue;
    const u = im.dataset.src; im.removeAttribute('data-src'); if (i === c) { im.loading = 'eager'; im.fetchPriority = 'high'; } im.src = u;
    const bg = $('.bg', el); if (bg) bg.style.backgroundImage = `url("${u}")`;
  }
  dehydrateFar(c);
}
function goTo(i, smooth = true) { const f = $('#feed'); if (i < 0 || i > maxIdx() || !S.list.length) return; f.scrollTo({ top: i * f.clientHeight, behavior: smooth ? 'smooth' : 'instant' }); if (!smooth) activate(i); }

// v30: بطاقات TikTok/Instagram فيها iframe من دومين آخر: اللمسة فوقو ما توصلش للفيد (السحب ما يبدّلش الفيديو).
// 1) شريطين شفافين (فوق/تحت الـiframe) ديما يسحبو الفيد. 2) الـiframe يتصغّر ليدخل كامل بين الشريطين بلا ما يتغطى بالنص ولا يتسكرول من داخلو.
const EMB_W = 360, EMB_H = 640;
function fitEmb(el) {
  try {
    const e = $('.emb', el), info = $('.info', el); if (!e || !info) return;
    const sh = el.clientHeight, top = e.offsetTop;
    let bottom = sh - info.offsetTop + 6; if (sh - top - bottom < 260) bottom = parseFloat(getComputedStyle(e).bottom) || bottom;
    el.style.setProperty('--embB', bottom + 'px');
    const hh = sh - top - bottom, ww = e.clientWidth || EMB_W;
    el.style.setProperty('--es', String(Math.max(0.4, Math.min(1, hh / EMB_H, ww / EMB_W)).toFixed(3)));
  } catch {}
}
addEventListener('resize', () => { const el = slideEl(S.idx); if (el && $('.emb', el)) fitEmb(el); });
// سحبة قصيرة ولكن واضحة (>40px) لازم تبدّل الفيديو كيما التيك توك، حتى كان السكرول الطبيعي رجّع للفيديو لي كان
(() => {
  const f = $('#feed'); let g = null;
  f.addEventListener('touchstart', (e) => { g = e.touches.length === 1 ? { y: e.touches[0].clientY, t: Date.now(), i: Math.round(f.scrollTop / f.clientHeight) } : null; }, { passive: true });
  f.addEventListener('touchcancel', () => { g = null; }, { passive: true });
  f.addEventListener('touchend', (e) => {
    const d = g; g = null; if (!d || S.tab !== 'videos' || S.sheet || !e.changedTouches.length) return;
    const dy = e.changedTouches[0].clientY - d.y; if (Math.abs(dy) < 40 || Date.now() - d.t > 900) return;
    let last = -1, same = 0, n = 0;
    const iv = setInterval(() => {
      const h = f.clientHeight, st = f.scrollTop; n++;
      same = Math.abs(st - last) < 0.5 ? same + 1 : 0; last = st;
      if (same < 2 && n < 20) return; clearInterval(iv);
      const r = st % h; if (r > 2 && h - r > 2) return;
      if (Math.round(st / h) !== d.i) return; // السكرول الطبيعي بدّل
      const next = d.i + (dy < 0 ? 1 : -1); if (next >= 0 && next <= maxIdx()) goTo(next, true);
    }, 60);
  }, { passive: true });
})();

// ---------- YouTube ----------
let ytP = null;
function ytApi() {
  if (ytP) return ytP;
  ytP = new Promise((res) => {
    if (window.YT && window.YT.Player) return res(window.YT);
    const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { prev && prev(); res(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; document.head.appendChild(s);
  });
  return ytP;
}
async function getPlayers() {
  if (S.players.length) return S.players;
  if (S._mk) return S._mk;
  S._mk = (async () => {
    S._pn = 1;
    S.players = [await mkPlayer(0)];
    // v34: المشغل الثاني (يحضّر الفيديو الجاي) نصنعوه من بعد، كي يرتاح المتصفح: قبل كانو 2 iframes (~1MB) قبل أول فيديو
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
    setTimeout(() => idle(async () => { try { const P2 = await mkPlayer(1); S.players.push(P2); preloadNext(); } catch {} }, { timeout: 4000 }), 2500);
    return S.players;
  })();
  return S._mk;
}
async function mkPlayer(n) {
    const YT = await ytApi();
    return new Promise((res) => {
      const wrap = document.createElement('div'); wrap.className = 'pwrap hide'; wrap.innerHTML = `<div id="yt${n}"></div>`; $('#feed').appendChild(wrap);
      const P = { wrap, vid: null, p: null, n };
      P.p = new YT.Player(`yt${n}`, {
        host: 'https://www.youtube.com', width: '100%', height: '100%',
        playerVars: { autoplay: 0, playsinline: 1, rel: 0, modestbranding: 1, controls: 0, fs: 0, iv_load_policy: 3, disablekb: 1, hl: 'ar', cc_lang_pref: 'ar', cc_load_policy: 1, origin: location.origin },
        events: { onReady: () => res(P), onStateChange: (e) => onState(P, e.data), onApiChange: () => { if (P === S.active) applyCaptions(P); }, onError: (e) => { if (P === S.active) { if ([100, 101, 150].includes(e && e.data)) { const bi = S.list[S.idx]; if (bi && bi.platform === 'youtube') markBad(bi.id); } toast('الفيديو هذا ما يتشغلش هنا، نفوتو للتالي'); setTimeout(() => goTo(S.idx + 1), 1200); } } },
      });
    });
}
function placeWrap(P, i) {
  const el = slideEl(i); if (!el) return;
  P.wrap.style.top = el.offsetTop + 'px'; P.wrap.style.height = el.offsetHeight + 'px';
  const it = S.list[i]; P.wrap.classList.toggle('short', !!it.short); P.wrap.classList.toggle('long', !it.short);
}
function pauseActive() { try { S.active && S.active.p.pauseVideo(); } catch {} }
function updatePlayIcon(playing) { const ico = $('#play-ico'); if (ico) ico.innerHTML = (playing ? ICON.pause : ICON.play).replace(/^<svg[^>]*>|<\/svg>$/g, ''); }

async function activate(i) {
  if (S.tab !== 'videos' || i < 0 || i >= S.list.length || i === S.idx) return;
  watchEnd(true);
  const prevEl = slideEl(S.idx); if (prevEl) { prevEl.classList.remove('playing', 'paused'); const e = $('.emb', prevEl); if (e) e.innerHTML = ''; }
  const prevI = S.idx; S.idx = i; const it = S.list[i]; const el = slideEl(i); loadNear(i);
  if (S.resume && it.key !== S.resume.key) { S.resume = null; S.resumeAt = null; } // تحرّك لفيديو آخر: الرجوع كمل
  if (prevI >= 0 && i > prevI + 1 && i - prevI <= 6) for (let j = prevI + 1; j < i; j++) markSeen(S.list[j]); // سحبة سريعة فوّتت بطاقات: فاتو
  clearInterval(S.timers.stats); clearInterval(S.timers.prog);
  if (it.platform !== 'youtube') {
    pauseActive(); S.players.forEach((P) => P.wrap.classList.add('hide')); S.active = null;
    const e = $('.emb', el); if (e) e.innerHTML = `<iframe src="${esc(socialEmbed(it))}" allow="autoplay; encrypted-media; picture-in-picture; clipboard-write" allowfullscreen loading="lazy"></iframe>`;
    fitEmb(el);
    watchStart(it); S.timers.prog = setInterval(() => watchTick(true, 0, 0), 500);
    preloadNext(); return;
  }
  const players = await getPlayers();
  if (S.idx !== i) return; // تبدلت في الطريق
  let P = players.find((x) => x.vid === it.id) || players.find((x) => x !== S.active) || players[0];
  const other = players.find((x) => x !== P);
  if (other) { try { other.p.pauseVideo(); } catch {} other.wrap.classList.add('hide'); }
  S.active = P; placeWrap(P, i); P.wrap.classList.remove('hide');
  if (!S.sound) { try { P.p.mute(); } catch {} showUnmute(el); } else { try { P.p.unMute(); } catch {} }
  try {
    const rs = S.resumeAt && S.resumeAt.key === it.key ? S.resumeAt.t : 0; if (rs) S.resumeAt = null; // v38: رجوع للتطبيق: نكمّلو من نفس الثانية
    if (P.vid === it.id) { if (rs) P.p.seekTo(rs, true); else if (!S._resume) P.p.seekTo(0, true); P.p.playVideo(); } else { P.p.loadVideoById(rs ? { videoId: it.id, startSeconds: rs } : it.id); P.vid = it.id; P.loads = (P.loads || 0) + 1; }
    P.p.setPlaybackRate(S.rate);
  } catch {}
  watchStart(it);
  S.timers.prog = setInterval(progress, 250);
  refreshStats(it); S.timers.stats = setInterval(() => refreshStats(it), 60000);
  preloadNext();
}
const RECYCLE_N = 18; // مشغل يوتيوب يكبر في الذاكرة مع كل فيديو: بعد 18 فيديو نبدّلو المشغل المخبّي بواحد جديد
const saveData = () => { try { return !!(navigator.connection && navigator.connection.saveData); } catch { return false; } };
function recyclePlayer(Q) {
  if (S._rec || Q === S.active) return; S._rec = true;
  try { Q.p.destroy(); } catch {} Q.wrap.remove(); S.players = S.players.filter((x) => x !== Q);
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 800));
  idle(async () => { try { const P2 = await mkPlayer(++S._pn); S.players.push(P2); } catch {} S._rec = false; preloadNext(); }, { timeout: 3000 });
}
function preloadNext() {
  const n = S.list[S.idx + 1];
  [S.idx + 1, S.idx + 2].forEach((j) => { const x = S.list[j]; if (x && x.platform === 'youtube') { const im = new Image(); im.src = posterUrl(x); } });
  if (!n || n.platform !== 'youtube' || !S.players.length || !S.active) return;
  // v38: السحب السريع ما يحضّرش: نستناو المستعمل يحبس على الكارطة (650ms) باش ما نثقّلوش السحبة بفيديو مخبّي
  const at = S.idx; clearTimeout(S._preT); S._preT = setTimeout(() => { if (S.idx === at) preloadNow(n); }, 650);
}
function preloadNow(n) {
  if (!S.active || document.hidden) return;
  const Q = S.players.find((x) => x !== S.active);
  if (Q && (Q.loads || 0) >= RECYCLE_N) { recyclePlayer(Q); return; }
  // v38: نحضّرو الفيديو الجاي في المشغل المخبّي: نحمّلوه مكتوم (يبدا يخزّن)، وonState يوقفو في الحين. كي يوصل المستعمل يبدا بلا ما يستنى الشبكة
  // «توفير البيانات» في التيليفون: نحضّرو غير المعلومات (cue) بلا فيديو
  if (Q && Q.vid !== n.id) { try { Q.p.mute(); if (saveData()) Q.p.cueVideoById(n.id); else Q.p.loadVideoById(n.id); Q.vid = n.id; Q.loads = (Q.loads || 0) + 1; } catch {} }
}
function onState(P, st) {
  if (P !== S.active) { if (st === 1) { try { P.p.pauseVideo(); } catch {} } return; }
  const el = slideEl(S.idx); if (!el) return;
  if (st === 1) { el.classList.add('playing'); el.classList.remove('paused'); updatePlayIcon(true); capRetry(P); try { P.p.setPlaybackRate(S._held ? 2 : S.rate); } catch {} }
  if (st === 2) { el.classList.add('paused'); updatePlayIcon(false); }
  if (st === 0) { updatePlayIcon(false); markComplete(); if (S.settings.autoNext && S.idx < S.list.length - 1) goTo(S.idx + 1); else el.classList.add('paused'); }
}
function progress() {
  const P = S.active; if (!P) return; const el = slideEl(S.idx); if (!el) return;
  let cur = 0, dur = 0, st = -1; try { cur = P.p.getCurrentTime() || 0; dur = P.p.getDuration() || 0; st = P.p.getPlayerState(); } catch {}
  watchTick(st === 1, cur, dur);
  const b = $('.prog b', el); if (b && dur) b.style.width = Math.min(100, (cur / dur) * 100) + '%';
  const t = $('.time', el); if (t) t.textContent = `${clock(cur)} / ${dur ? clock(dur) : (S.list[S.idx].duration ? clock(S.list[S.idx].duration) : '--')}`;
}
async function refreshStats(it) {
  try {
    const s = await api('/api/stats?id=' + encodeURIComponent(it.id)); const el = $(`#feed .slide[data-key="${CSS.escape(it.key)}"]`); if (!el || !s) return;
    it.stats = { ...(it.stats || {}), ...Object.fromEntries(Object.entries(s).filter(([, v]) => v != null)) };
    if (s.likes != null) $('.rb.like span:last-child', el).textContent = num(s.likes);
    if (s.comments != null) $('.rb.cmt span:last-child', el).textContent = num(s.comments);
    const v = $('.views', el); if (v && s.views != null) v.textContent = `👁 ${num(s.views)} مشاهدة`;
  } catch {}
}
function socialEmbed(it) {
  const u = it.url || '';
  if (it.platform === 'tiktok') { const m = u.match(/video\/(\d+)/); return m ? `https://www.tiktok.com/embed/v2/${m[1]}` : u; }
  if (it.platform === 'instagram') { const m = u.match(/instagram\.com\/(p|reel|tv)\/([\w-]+)/); return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed/` : u; }
  if (it.platform === 'facebook') return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u)}&show_text=false`;
  return u;
}

// الصوت: المتصفح يمنع الصوت قبل أول لمسة، نبداو مكتومين
function showUnmute(el) {
  if (S.sound || !el || $('.unmute', el)) return;
  el.insertAdjacentHTML('beforeend', '<button class="unmute" data-act="unmute">🔇 اضغط للصوت</button>');
}
function enableSound() {
  if (S.sound) return; S.sound = true; $$('.unmute').forEach((b) => b.remove());
  try { S.active && (S.active.p.unMute(), S.active.p.setVolume(100)); } catch {}
}

// ---------- الترجمة ----------
function capMode(it) { if (S.cap[it.key]) return S.cap[it.key]; return S.settings.arDefault && !isArabic(it.title) ? 'ar' : 'off'; }
function applyCaptions(P) {
  const it = S.list[S.idx]; if (!P || !it || P !== S.active) return; const mode = capMode(it); const p = P.p;
  try {
    if (mode === 'off') { p.unloadModule && p.unloadModule('captions'); return; }
    p.loadModule && p.loadModule('captions');
    const list = p.getOption('captions', 'tracklist') || []; const cur = p.getOption('captions', 'track') || {};
    if (mode === 'orig') { if (cur.translationLanguage || !cur.languageCode) { const base = list.find((t) => t.kind !== 'asr') || list[0]; if (base) p.setOption('captions', 'track', base); } return; }
    if ((cur.languageCode || '').startsWith('ar') || (cur.translationLanguage && cur.translationLanguage.languageCode === 'ar')) return;
    const ar = list.find((t) => (t.languageCode || '').startsWith('ar')); if (ar) return p.setOption('captions', 'track', ar);
    const base = list.find((t) => t.kind !== 'asr') || list[0] || (cur.languageCode ? cur : null); if (!base) return;
    p.setOption('captions', 'track', { ...base, translationLanguage: { languageCode: 'ar', languageName: 'العربية' } });
    setTimeout(() => { // مرة وحدة: نعاود نحمّل الفيديو من نفس الثانية كي الترجمة ما تثبتش
      try { const now = p.getOption('captions', 'track') || {}; if (P === S.active && capMode(it) === 'ar' && !(now.translationLanguage && now.translationLanguage.languageCode === 'ar') && S._ccReload !== it.id) { S._ccReload = it.id; p.loadVideoById({ videoId: it.id, startSeconds: Math.max(0, (p.getCurrentTime() || 0) - 0.5) }); } } catch {}
    }, 1200);
  } catch {}
}
function capRetry(P) { [400, 1500, 3500, 7000].forEach((t) => setTimeout(() => applyCaptions(P), t)); }
function setCap(it, mode) {
  S.cap[it.key] = mode; const el = slideEl(S.idx);
  if (el) { const tr = $('.rb.tr', el); if (tr) { tr.classList.toggle('off', mode !== 'ar'); tr.setAttribute('aria-pressed', mode === 'ar'); } const cc = $('.cb.cc', el); if (cc) { cc.classList.toggle('on', mode !== 'off'); cc.setAttribute('aria-pressed', mode !== 'off'); } }
  applyCaptions(S.active); if (mode !== 'off') capRetry(S.active);
  toast(mode === 'ar' ? 'الترجمة العربية خدامة' : mode === 'orig' ? 'الترجمة بلغة الفيديو' : 'الترجمة طافية');
}

// ---------- ضغط مطول = 2x، ضغطة قصيرة = تشغيل/توقيف ----------
(() => {
  let timer = null, down = null;
  const feed = $('#feed');
  const reset = () => { clearTimeout(timer); if (S._held) { S._held = false; try { S.active && S.active.p.setPlaybackRate(S.rate); } catch {} $('#speed2x').classList.add('hidden'); } down = null; };
  feed.addEventListener('pointerdown', (e) => {
    if (!e.target.classList.contains('hold') || (e.button && e.button !== 0)) return;
    down = { x: e.clientX, y: e.clientY, t: Date.now() }; clearTimeout(timer);
    timer = setTimeout(() => { if (!down || !S.active) return; S._held = true; try { S.active.p.setPlaybackRate(2); S.active.p.playVideo(); } catch {} $('#speed2x').classList.remove('hidden'); if (navigator.vibrate) navigator.vibrate(15); }, 300);
  });
  feed.addEventListener('pointermove', (e) => { if (down && Math.abs(e.clientY - down.y) > 10) { if (!S._held) { clearTimeout(timer); down = null; } } });
  feed.addEventListener('pointerup', (e) => {
    if (!down) return; const wasHeld = S._held; const d = down; reset();
    if (wasHeld || Date.now() - d.t > 600) return;
    if (!S.sound) { enableSound(); try { S.active && S.active.p.playVideo(); } catch {} return; }
    togglePlay();
  });
  feed.addEventListener('pointercancel', reset);
  feed.addEventListener('contextmenu', (e) => { if (e.target.classList.contains('hold')) e.preventDefault(); });
})();
function togglePlay() { const P = S.active; if (!P) return; try { P.p.getPlayerState() === 1 ? P.p.pauseVideo() : P.p.playVideo(); } catch {} }
document.addEventListener('pointerdown', (e) => { if (!S.sound && !e.target.classList.contains('hold')) enableSound(); }, { capture: true });

// ---------- التصويت ----------
const allItems = () => [...S.items.videos, ...S.items.news];
const findItem = (key) => S.list.find((x) => x.key === key) || allItems().find((x) => x.key === key);
const haptic = () => { try { if (navigator.vibrate && !matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate(8); } catch {} }; // اهتزاز خفيف (أندرويد)
function applyVoteUi(key, mv) {
  allItems().concat(S.list).forEach((x) => { if (x.key === key) x.myVote = mv; });
  $$(`[data-key="${CSS.escape(key)}"]`).forEach((root) => {
    $$('[data-act="like"]', root).forEach((b) => { b.classList.toggle('on', mv === 'like'); b.setAttribute('aria-pressed', mv === 'like'); });
    $$('[data-act="dislike"]', root).forEach((b) => { b.classList.toggle('on', mv === 'dislike'); b.setAttribute('aria-pressed', mv === 'dislike'); });
  });
}
async function vote(key, v, reason) {
  const it = findItem(key); if (!it) return false;
  const k = voteKey(); if (needKey() && !k) { if (!S.meta.login) toast('التصويت يحتاج الرابط الخاص (المفتاح)'); return false; }
  const send = v !== 'clear' && it.myVote === v && !reason ? 'clear' : v;
  if (!S.srvUp) { // v37: السيرفر راقد: التصويت يبان فورا ويتحفظ في الجهاز، يتبعث كي يفيق
    qAdd('/api/feedback', { key, vote: send, ...(reason ? { reason } : {}) }); applyVoteUi(key, send === 'clear' ? null : send); haptic();
    if (!reason) toast('تسجل في الجهاز، يتبعث كي يفيق السيرفر');
    return send;
  }
  const prevVote = it.myVote ?? null; applyVoteUi(key, send === 'clear' ? null : send); haptic(); // v38: اللايك يبان في الحين (تفاؤلي) ويرجع كيما كان إذا فشل
  try {
    await api('/api/feedback', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(needKey() ? { 'x-vote-key': k } : {}) }, body: JSON.stringify({ key, vote: send, ...(reason ? { reason } : {}) }) });
    if (!reason) toast(send === 'like' ? 'مليح، نجيبلك كيفه أكثر' : send === 'dislike' ? 'مفهوم، ما نزيدش نجيبلك كيفه' : 'تنحى التصويت');
    return send;
  } catch (e) {
    applyVoteUi(key, prevVote);
    if (e.status === 403) { localStorage.removeItem('voteKey'); clearSnap(); S.meta.authed = false; if (S.meta.login) openLogin('الدخول انتهى ولا المفتاح غالط، دخّل كلمة السر.'); else toast('مفتاح التصويت غالط، عاود حل الرابط الخاص'); }
    else if (e.status === 429) toast('بزاف في وقت قصير، استنى شوية');
    else toast('ما تسجلش، عاود');
    return false;
  }
}
const PEN_AR = { hype: 'مبالغة/عنوان مثير', shallow: 'سطحي', dup: 'مكرر', similarDisliked: 'يشبه حاجة ماعجبتكش', seen: 'تفرجت فيه', long: 'طويل', channel: 'الحساب ماعجبكش', topic: 'مجال نقصتو', alreadyLiked: 'عجبك من قبل', nearDuplicate: 'نفس المعلومة' };
const SIG_AR = { more: 'مليح، نجيبلك أكثر من هذا', idea: 'تسجلت كفكرة مشروع 💡', applicable: 'تسجل: قابل للتطبيق', less: 'مفهوم، نقصو من هذا النوع' };
const REASONS = [['topic', 'الموضوع ما يهمنيش'], ['shallow', 'المعلومات سطحية'], ['known', 'نعرفها من قبل'], ['creator', 'صاحب المحتوى ماهوش مفيد'], ['long', 'طويل بلا فايدة'], ['unreliable', 'معلومات ماهيش موثوقة'], ['dup', 'محتوى مكرر'], ['goals', 'ما يناسبش أهدافي'], ['block_account', 'ما تورّينيش هذا الحساب مرة أخرى']];
function dislikeReasons(key) {
  openSheet('علاش ماعجبكش؟ (اختياري)', `<p class="note">اختار سبب باش نفهمو أكثر، ولا سكّر برك.</p>
    <div class="dgrid">${REASONS.map(([c, t]) => `<button class="dbtn" data-act="reason" data-key="${esc(key)}" data-r="${c}">${esc(t)}</button>`).join('')}</div>`);
}

// ---------- الأزرار (تفويض) ----------
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act; const root = b.closest('[data-key]'); const key = root && root.dataset.key; const it = key ? findItem(key) : null;
  switch (act) {
    case 'end-refresh': endRefresh(b); break;
    case 'emb-go': { const sl = b.closest('.slide'); if (sl) sl.classList.add('tt-i'); break; }
    case 'like': { const r = await vote(key, 'like'); if (r) setTimeout(refreshUpcoming, 500); break; }
    case 'dislike': {
      const r = await vote(key, 'dislike');
      if (r === 'dislike') { dislikeReasons(key); if (it && it.kind !== 'news' && root.classList.contains('slide')) setTimeout(() => goTo(S.idx + 1), 700); setTimeout(refreshUpcoming, 900); }
      else if (r) setTimeout(refreshUpcoming, 500);
      break;
    }
    case 'reason': { const ok = await vote(b.dataset.key, 'dislike', b.dataset.r); if (ok) { closeSheet(); toast(b.dataset.r === 'block_account' ? 'مفهوم، الحساب هذا تحبس وما يبانش مرة أخرى' : 'شكرا، فهمنا'); setTimeout(refreshUpcoming, 400); } break; }
    case 'sig': { const k2 = b.dataset.key; const it2 = findItem(k2); if (!it2) break; const r = await postKey('/api/signal', { key: k2, type: b.dataset.t }); if (r) { toast(SIG_AR[b.dataset.t] || 'تسجل'); closeSheet(); setTimeout(refreshUpcoming, 300); } break; }
    case 'smart': openSmart(); break;
    case 'prio': { const r = await postKey('/api/prefs', { priority: { [b.dataset.d]: +b.dataset.v } }); if (r) { openSmart(); S._dirty = true; } break; }
    case 'wt': { const cur = (S._ins && S._ins.weights && S._ins.weights.ranking) || {}; const w = {}; for (const [k] of WT_KEYS) w[k] = +(cur[k] || 0).toFixed(3); w[b.dataset.k] = Math.max(0, Math.min(1, +(w[b.dataset.k] + +b.dataset.v).toFixed(3))); const r = await postKey('/api/prefs', { weights: w }); if (r) { openSmart(); S._dirty = true; } break; }
    case 'wt-reset': { const r = await postKey('/api/prefs', { weights: null }); if (r) { toast('رجعت الأوزان الافتراضية'); openSmart(); S._dirty = true; } break; }
    case 'mode': { const r = await postKey('/api/prefs', { mode: b.dataset.m }); if (r) { toast('تبدّل الوضع'); openSmart(); S._dirty = true; } break; }
    case 'unblock': { const r = await postKey('/api/prefs', { unblock: b.dataset.c }); if (r) { toast('ترفع الحظر'); openSmart(); S._dirty = true; } break; }
    case 'incl': { const r = await postKey('/api/prefs', { includeTopic: b.dataset.t }); if (r) { openSmart(); S._dirty = true; } break; }
    case 'reset': { if (!confirm('متأكد؟ نرجعو الخوارزمية من الصفر (نحفظو نسخة احتياطية).')) break; const r = await postKey('/api/reset', {}); if (r) { toast('ترجعت الخوارزمية من الصفر'); closeSheet(); await loadFeeds(); renderAll(); } break; }
    case 'add-domain': { const name = ($('#nd-name') || {}).value || ''; const kw = (($('#nd-kw') || {}).value || '').split(/[,،]/).map((x) => x.trim()).filter(Boolean); if (name.trim().length < 2) { toast('اكتب اسم المجال'); break; } const r = await postKey('/api/domains', { action: 'add', name: name.trim(), keywords: kw }); if (r) { toast('بدينا ندوّرو على مصادر حقيقية…'); openDomains(); } break; }
    case 'manage-domains': openManage(); break;
    case 'social': openSocial(); break;
    case 'waste-go': { const last = (S._hist || []).slice(-1)[0]; const j = window.Waste ? Waste.nextDifferent(S.list, S.idx, last) : -1; wasteClose(); if (j > 0) goTo(j); else toast('ما لقيناش حاجة مختلفة دركا'); break; }
    case 'waste-no': wasteClose(); break;
    case 'mydata': openMyData(); break;
    case 'report': openReport(); break;
    case 'projects': openProjects(); break;
    case 'pj-open': S._pjOpen = S._pjOpen === b.dataset.id ? null : b.dataset.id; openProjects(); break;
    case 'pj-new': pjDo(b, { action: 'create', name: b.dataset.n || ($('#pj-name').value || '').trim() }); break;
    case 'pj-del': if (confirm('نحذفو هاذ المشروع وكل ما فيه؟')) pjDo(b, { action: 'delete', id: b.dataset.id }); break;
    case 'pj-add': pjDo(b, { action: 'add', id: b.dataset.id, list: b.dataset.l, text: ($('#pj-' + b.dataset.l).value || '').trim() }); break;
    case 'pj-rm': pjDo(b, { action: 'remove', id: b.dataset.id, list: b.dataset.l, itemId: b.dataset.i }); break;
    case 'pj-task': pjDo(b, { action: 'task', id: b.dataset.id, text: ($('#pj-task').value || '').trim() }); break;
    case 'pj-tg': pjDo(b, { action: 'toggle', id: b.dataset.id, itemId: b.dataset.i }); break;
    case 'pj-kpi': pjDo(b, { action: 'kpi', id: b.dataset.id, name: ($('#pj-kn').value || '').trim(), target: ($('#pj-kt').value || '').replace(/[\s,]/g, ''), current: ($('#pj-kc').value || '').replace(/[\s,]/g, '') }); break;
    case 'cost': openCost(); break;
    case 'restore': if (confirm('نرجعو لهاذ النسخة؟ الحالة الحالية تتحفظ نسخة احتياطية قبل.')) { const r = await mgmt('/api/restore', { key: b.dataset.k }); if (r) { toast('رجعت النسخة (' + r.votes + ' تصويت)'); S._dirty = true; openMyData(); } } break;
    case 'forget': { const t = prompt('هذا يحذف نهائيا كل التصويتات والإشارات والتفضيلات والنسخ الاحتياطية (المجالات والروابط والمحفوظات يبقاو). باش تأكد اكتب: احذف'); if (t === 'احذف') { const r = await mgmt('/api/forget', { confirm: 'احذف' }); if (r) { toast('تحذفت الذاكرة'); S._dirty = true; openMyData(); } } else if (t != null) toast('ما تحذف والو'); break; }
    case 'lab': openLab(b.dataset.t || 'project'); break;
    case 'lab-run': labRun(); break;
    case 'ex-run': exRun(); break;
    case 'lab-cmp': labCompare(); break;
    case 'lab-run-cmp': labRunCmp(); break;
    case 'so-add': soAdd(); break;
    case 'so-del': if (confirm('نحذفو هذا الرابط؟')) { if (await mgmt('/api/social', { action: 'delete', key: b.dataset.k })) { S._dirty = true; toast('تحذف'); openSocial(); } } break;
    case 'so-chk': { const r = await mgmt('/api/social', { action: 'recheck', key: b.dataset.k }); if (r) { toast(SO_ST[(r.item || {}).status] || 'تعاود التحقق'); S._dirty = true; openSocial(); } break; }
    case 'plat': { const off = new Set((S._ins && S._ins.platformsOff) || []); off.has(b.dataset.p) ? off.delete(b.dataset.p) : off.add(b.dataset.p); const r = await postKey('/api/prefs', { platformsOff: [...off] }); if (r) { S._dirty = true; openSmart(); } break; }
    case 'reload-domains-sheet': openDomains(); break;
    case 'dm-up': case 'dm-down': dmMove(b.dataset.d, act === 'dm-up' ? -1 : 1); break;
    case 'dm-edit': S.manEdit = b.dataset.d; renderManage(); { const i = $('#dm-name'); if (i) i.focus(); } break;
    case 'dm-cancel': S.manEdit = null; renderManage(); break;
    case 'dm-save': dmSave(b.dataset.d, false); break;
    case 'dm-reset-name': dmSave(b.dataset.d, true); break;
    case 'dm-archive': case 'dm-restore': dmArchive(b.dataset.d, act === 'dm-archive'); break;
    case 'dm-sources': openSources(b.dataset.d); break;
    case 'src-trust': if (await mgmt('/api/sources', { action: 'trust', code: b.dataset.d, channelId: b.dataset.c, grade: b.dataset.g })) { S._dirty = true; toast('تسجلت درجة الثقة'); await openSources(b.dataset.d); } break;
    case 'src-act': srcAct(b.dataset.d, b.dataset.c, b.dataset.a, b.dataset.n); break;
    case 'dom-act': { const r = await postKey('/api/domains', { action: b.dataset.a, code: b.dataset.d }); if (r) { toast(b.dataset.a === 'refresh' ? 'نعاودو ندوّرو…' : 'تم'); if (b.dataset.a !== 'refresh') { S.meta = await api('/api/meta'); S.meta.domains.forEach(([k, n]) => (DOM_AR[k] = n)); await loadFeeds(); renderAll(); } openDomains(); } break; }
    case 'tr': if (it) setCap(it, capMode(it) === 'ar' ? 'off' : 'ar'); break;
    case 'cc': if (it) setCap(it, capMode(it) === 'off' ? 'orig' : 'off'); break;
    case 'speed': { const rs = [1, 1.25, 1.5, 2]; S.rate = rs[(rs.indexOf(S.rate) + 1) % rs.length]; try { S.active.p.setPlaybackRate(S.rate); } catch {} $$('.cb.spd').forEach((x) => (x.textContent = S.rate + 'x')); break; }
    case 'fs': fullscreen(it); break;
    case 'comments': if (it) openComments(it); break;
    case 'save': if (it) toggleSave(it); break;
    case 'share': if (it) share(it); break;
    case 'why': if (it) openWhy(it); break;
    case 'unmute': enableSound(); break;
    case 'clear-domain': setDomain('all'); break;
    case 'topic': setTopic({ k: b.dataset.k, label: b.dataset.l }); break;
    case 'clear-topic': setTopic(null); break;
    case 'domain': setDomain(b.dataset.d); closeSheet(); break;
    case 'jump': closeSheet(); jumpTo(b.dataset.k); break;
    case 'unsave': S.saved = S.saved.filter((x) => x.key !== b.dataset.k); LS.set('rilzat:saved', S.saved); savedRemote({ op: 'remove', key: b.dataset.k }); syncSaved(b.dataset.k); openSaved(); break;
    case 'set-key': { const k = cleanKey(prompt('دخّل مفتاح التصويت:')); if (k) { localStorage.setItem('voteKey', k); S.sigOff = false; toast('تسجل المفتاح'); } openSettings(); break; }
    case 'del-key': localStorage.removeItem('voteKey'); clearSnap(); toast('تنحى المفتاح من الجهاز'); openSettings(); break;
    case 'login': openLogin(); break;
    case 'logout': try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); } catch {} S.meta.authed = false; clearSnap(); toast('خرجت'); openSettings(); break;
    case 'reload': closeSheet(); toast('نحدّثو…'); try { await loadFeeds(); renderAll(); toast('تحدّث'); } catch { toast('ما قدرناش نحدّثو دركا'); } break;
  }
});
['change'].forEach((ev) => document.addEventListener(ev, (e) => {
  const t = e.target; if (!t.dataset || !t.dataset.set) return;
  S.settings[t.dataset.set] = t.checked; LS.set('rilzat:settings', S.settings);
}));
// شريط التقدم: نقدر نجرّو
(() => {
  let drag = null;
  const seekAt = (el, x) => { const r = el.getBoundingClientRect(); const f = Math.min(1, Math.max(0, (x - r.left) / r.width)); try { const d = S.active.p.getDuration(); if (d) { S.active.p.seekTo(f * d, true); $('b', el).style.width = f * 100 + '%'; } } catch {} };
  document.addEventListener('pointerdown', (e) => { const p = e.target.closest('.prog'); if (!p || !S.active) return; drag = p; p.setPointerCapture && p.setPointerCapture(e.pointerId); seekAt(p, e.clientX); });
  document.addEventListener('pointermove', (e) => { if (drag) seekAt(drag, e.clientX); });
  document.addEventListener('pointerup', () => (drag = null));
})();

function fullscreen(it) {
  const el = it && !it.short && S.active ? S.active.wrap : document.documentElement;
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) { toast('الشاشة الكاملة ما تخدمش في هذا المتصفح'); return; }
  Promise.resolve(req.call(el)).then(() => { if (it && !it.short && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); }).catch(() => toast('الشاشة الكاملة ما تخدمش هنا'));
}
async function share(it) {
  const url = origUrl(it); const data = { title: it.title, text: it.title, url };
  try { if (navigator.share) { await navigator.share(data); signal('share', it); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('تنسخ الرابط'); signal('share', it); } catch { prompt('انسخ الرابط:', url); }
}
function toggleSave(it) {
  const i = S.saved.findIndex((x) => x.key === it.key);
  if (i >= 0) { S.saved.splice(i, 1); toast('تنحى من المحفوظات'); signal('unsave', it); savedRemote({ op: 'remove', key: it.key }); }
  else { S.saved.unshift({ key: it.key, kind: it.kind, title: it.title, platform: it.platform, id: it.id, url: it.url, short: it.short, domain: it.domain, channel: it.channel || it.account || it.source, published: it.published, savedAt: new Date().toISOString() }); toast('تحفظ ✓'); signal('save', it); savedRemote({ op: 'add', item: S.saved[0] }); }
  LS.set('rilzat:saved', S.saved); syncSaved(it.key);
}
function syncSaved(key) { const on = S.saved.some((x) => x.key === key); $$(`[data-key="${CSS.escape(key)}"] [data-act="save"]`).forEach((b) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
function jumpTo(key) {
  const v = S.items.videos.find((x) => x.key === key);
  if (v) { if (S.tab !== 'videos') setTab('videos'); let i = S.list.findIndex((x) => x.key === key); if (i < 0) { S.domain = 'all'; S.pin = key; updateBadges(); renderFeed(); i = S.list.findIndex((x) => x.key === key); } setTimeout(() => goTo(i, false), 60); return; }
  const n = S.items.news.find((x) => x.key === key) || S.saved.find((x) => x.key === key);
  if (n) window.open(n.kind === 'news' || !n.platform ? n.url : origUrl(n), '_blank', 'noopener');
}

// ---------- الورقة السفلية ----------
function openSheet(title, html, name = '') {
  const wasOpen = $('#sheet').classList.contains('open'); if (!wasOpen) S._opener = document.activeElement;
  S.sheet = name; $('#sheet-title').textContent = title; $('#sheet-body').innerHTML = html; $('#sheet-body').scrollTop = 0;
  $('#scrim').classList.remove('hidden'); $('#sheet').inert = false; $('#sheet').classList.add('open'); $('#sheet').setAttribute('aria-hidden', 'false');
  if (!wasOpen) { const c = $('#sheet-close'); if (c) c.focus({ preventScroll: true }); } // لوحة المفاتيح/قارئ الشاشة: التركيز يدخل للورقة
}
// الورقة المفتوحة: Escape يسكّرها، والتركيز ما يخرجش منها (Tab)، وكي تتسكّر التركيز يرجع للزر لي حلّها
document.addEventListener('keydown', (e) => {
  const sh = $('#sheet'); if (!sh.classList.contains('open')) return;
  if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
  if (e.key !== 'Tab') return;
  const f = $$('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])', sh).filter((x) => x.offsetParent !== null);
  if (!f.length) { e.preventDefault(); return; }
  const a = document.activeElement, first = f[0], last = f[f.length - 1];
  if (e.shiftKey && (a === first || !sh.contains(a))) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && (a === last || !sh.contains(a))) { e.preventDefault(); first.focus(); }
});
document.addEventListener('focusin', (e) => { const sh = $('#sheet'); if (sh.classList.contains('open') && !sh.contains(e.target)) { const c = $('#sheet-close'); if (c) c.focus({ preventScroll: true }); } });
function closeSheet() { if (S._dirty) { S._dirty = false; setTimeout(refreshUpcoming, 50); } if (S._domDirty) { S._domDirty = false; setTimeout(async () => { try { await loadFeeds(); renderAll(); } catch {} }, 50); } clearInterval(S.timers.dom); S.sheet = null; clearInterval(S.timers.cmt); $('#scrim').classList.add('hidden'); $('#sheet').classList.remove('open'); $('#sheet').setAttribute('aria-hidden', 'true'); $('#sheet').inert = true; const o = S._opener; S._opener = null; if (o && o.isConnected && typeof o.focus === 'function') try { o.focus({ preventScroll: true }); } catch {} }
$('#scrim').addEventListener('click', closeSheet); $('#sheet-close').addEventListener('click', closeSheet);
(() => { let y0 = null; const sh = $('#sheet'); sh.addEventListener('touchstart', (e) => { if ($('#sheet-body').scrollTop <= 0) y0 = e.touches[0].clientY; }, { passive: true }); sh.addEventListener('touchend', (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 80) closeSheet(); y0 = null; }, { passive: true }); })();

async function openComments(it) {
  const yt = it.platform === 'youtube'; const n = it.stats && it.stats.comments;
  openSheet(`التعليقات${n != null ? ' (' + num(n) + ')' : ''}`, '<div class="note">نجيبو التعليقات…</div>', 'comments');
  if (!yt) { $('#sheet-body').innerHTML = `<p class="note">${PLAT[it.platform] || 'المنصة'} ما يعطيش التعليقات واللايكات لتطبيقات برا.</p><a class="btn red" href="${esc(it.url)}" target="_blank" rel="noopener">شوفهم في ${PLAT[it.platform] || 'الأصل'}</a>`; return; }
  const load = async () => {
    if (S.sheet !== 'comments') return;
    try {
      const c = await api('/api/comments?id=' + encodeURIComponent(it.id));
      if (!c.available) { $('#sheet-body').innerHTML = `<p class="note">${esc(c.reason || 'التعليقات ماهيش متوفرة دركا.')}</p><a class="btn red" href="${esc(origUrl(it))}" target="_blank" rel="noopener">شوف التعليقات في يوتيوب ↗</a>`; clearInterval(S.timers.cmt); return; }
      $('#sheet-body').innerHTML = (c.comments.length ? c.comments.map((x) => `<div class="cmt"><b dir="auto">${esc(x.author)}</b> <span class="m">· ${esc(ago(x.published))}${x.likes ? ' · 👍 ' + num(x.likes) : ''}</span><div dir="auto">${esc(x.text)}</div></div>`).join('') : '<p class="note">ما كاين حتى تعليق.</p>') + `<p class="note">تتحدث كل 30 ثانية · ${esc(algiers(c.asOf))} (الجزائر)</p>`;
    } catch { $('#sheet-body').innerHTML = '<p class="note">ما قدرتش نجيب التعليقات دركا.</p>'; }
  };
  await load(); clearInterval(S.timers.cmt); S.timers.cmt = setInterval(load, 30000);
}
// F-24: مواضيع العنصر (من نصّو برك) وعناصر مرتبطة من نفس الفيد — ما نجيبوش روابط من برّا
function relatedOf(it, max = 3) {
  const te = new Set((it.entities || []).map((e) => e.k)); if (!te.size) return [];
  const all = [...S.items.videos, ...S.items.news]; const df = {}; for (const x of all) for (const e of x.entities || []) df[e.k] = (df[e.k] || 0) + 1;
  return all.filter((x) => x.key !== it.key).map((x) => { const sh = (x.entities || []).filter((e) => te.has(e.k)); return { x, sh, w: sh.reduce((s, e) => s + 1 / Math.log2(2 + (df[e.k] || 1)), 0) }; })
    .filter((r) => r.sh.length >= 2 || (r.sh.length === 1 && (df[r.sh[0].k] || 0) <= 5)).sort((a, b) => b.w - a.w).slice(0, max);
}
function relatedHTML(it) {
  const ents = it.entities || []; if (!ents.length) return '';
  const rel = relatedOf(it);
  return `<p class="note">المواضيع (اضغط باش تشوف غير هاذ الموضوع): ${ents.map((e) => `<button class="vchip" data-act="topic" data-k="${esc(e.k)}" data-l="${esc(e.label)}" aria-label="بيّن غير ${esc(e.label)}">${esc(e.label)}</button>`).join(' ')}</p>${rel.length ? `<div class="set"><div>مرتبط بهذا في الفيد<small>${rel.map((r) => `<button class="pill" data-act="jump" data-k="${esc(r.x.key)}" aria-label="روح لـ ${esc(r.x.title || '')}">${esc((r.x.title || '').slice(0, 60))}</button> <span class="note">(${r.sh.map((e) => esc(e.label)).join('، ')})</span>`).join('<br>')}</small></div></div>` : ''}`;
}
function openWhy(it) {
  const st = it.stats || {};
  openSheet('ليش جبتلي هذا؟', `<p style="font-size:16px;font-weight:700;line-height:1.7">${esc(it.reason || 'من الحسابات لي تتبعهم')}</p>
    ${it.why ? `<p class="note">علاش يفيدك: ${esc(it.why)}</p>` : ''}
    ${it.value ? `<div class="set"><div>قيمة المحتوى: <b>${+it.value.score}/100</b><small>${(it.value.reasons || []).map((r) => `${esc(r.text)} ${r.pts > 0 ? '+' : '−'}${Math.abs(+r.pts)}`).join(' · ')}</small></div></div><p class="note">قيمة المحتوى محسوبة بقواعد ثابتة من العنوان والوصف والمدة والمصدر، ماشي من عدد المشاهدات ولا من ذوقك.</p>` : ''}
    ${relatedHTML(it)}
    <p class="note">المجال: ${esc(DOM_AR[it.domain] || '—')} · ${esc(it.channel || it.account || it.source || '')}${it.curated ? ' · مختار ومراجَع' : ''}</p>
    ${st.asOf ? `<p class="note">الأرقام من ${st.source && st.source.includes('api') ? 'YouTube API' : 'يوتيوب (RSS، ماشي لحظية)'} · ${esc(algiers(st.asOf))} (الجزائر)</p>` : ''}
    ${it.explain ? `<div class="bars">${[['interest', 'اهتمامك', 30], ['value', 'القيمة', 25], ['goals', 'أهدافك', 20], ['cred', 'المصداقية', 15], ['fresh', 'الحداثة', 10]].map(([k, n, w]) => `<div class="bar"><span>${n} <small>${w}%</small></span><i><b style="width:${Math.round((it.explain[k] || 0) * 100)}%"></b></i></div>`).join('')}</div>
    ${Object.keys(it.explain.penalties || {}).length ? `<p class="note">عقوبات: ${Object.entries(it.explain.penalties).map(([k, v]) => `${esc(PEN_AR[k] || k)} −${v}`).join('، ')}</p>` : ''}` : ''}
    ${it.kind !== 'news' ? `<div class="dgrid" style="margin-top:10px">
      <button class="dbtn" data-act="sig" data-t="more" data-key="${esc(it.key)}">➕ جيبلي أكثر مثل هذا</button>
      <button class="dbtn" data-act="sig" data-t="idea" data-key="${esc(it.key)}">💡 حوّلها لفكرة مشروع</button>
      <button class="dbtn" data-act="sig" data-t="applicable" data-key="${esc(it.key)}">✅ قابل للتطبيق</button>
      <button class="dbtn" data-act="sig" data-t="less" data-key="${esc(it.key)}">➖ نقصلي هذا النوع</button>
      <button class="dbtn" data-act="reason" data-r="known" data-key="${esc(it.key)}">نعرفو من قبل</button>
      <button class="dbtn" data-act="reason" data-r="unreliable" data-key="${esc(it.key)}">ماهوش موثوق</button>
      <button class="dbtn" data-act="reason" data-r="block_account" data-key="${esc(it.key)}">🚫 ما تورّينيش هذا المصدر</button>
    </div>` : ''}
    <p class="note">«عجبني» و«ماعجبنيش» وشحال تتفرج يبدلو الترتيب تاع الفيديوهات الجاية فورا.</p>`);
}
async function openDomains() {
  const items = S.items[S.tab]; const c = {}; items.forEach((i) => (c[i.domain] = (c[i.domain] || 0) + 1));
  const opts = [['all', 'الكل', items.length], ...S.meta.domains.map(([k, n]) => [k, n, c[k] || 0]).filter((o) => o[2] > 0)];
  let custom = []; try { custom = (await api('/api/domains')).custom || []; } catch {}
  const ST = { searching: '⏳ قاعد يدوّر على مصادر…', loading: '⏳ لقينا مصادر، قاعد نجيب الفيديوهات…', done: '✓ جاهز', empty: 'ما لقيناش مصادر كافية', failed: '⚠ فشل البحث' };
  const html = `<div class="dgrid">${opts.map(([k, n, x]) => `<button class="dbtn ${k === S.domain ? 'on' : ''}" data-act="domain" data-d="${k}">${esc(n)} <small>${x}</small></button>`).join('')}</div>
    <button class="btn" style="width:100%;margin-top:12px" data-act="manage-domains">⚙ إدارة المجالات والمصادر</button>
    <button class="btn" style="width:100%;margin-top:8px" data-act="social">🔗 روابط TikTok · Instagram · Facebook</button>
    ${S.tab === 'videos' ? `<h3 style="font-size:15px;margin:18px 0 8px">+ إضافة مجال</h3>
    <input id="nd-name" class="search-in" placeholder="مثلا: صناعة مواد التغليف" maxlength="80">
    <input id="nd-kw" class="search-in" style="margin-top:8px" placeholder="كلمات إضافية بالإنجليزية (اختياري، فاصلة بيناتهم)">
    <button class="btn red" style="margin-top:8px;width:100%" data-act="add-domain">زيد المجال ودوّر على مصادر</button>
    <p class="note">النظام يدوّر في يوتيوب على قنوات حقيقية، يتأكد منها بالـRSS، ويزيد فيديوهاتها للصفحة الرئيسية. بلا تكلفة.</p>
    ${custom.map((d) => `<div class="cdom"><div><b>${esc(d.name)}</b> <small>${ST[d.status] || esc(d.status)}${d.paused ? ' · موقوف' : ''}</small><div class="note">${(d.channels || []).length} مصدر مقبول · ${d.liveCount || 0} فيديو${(d.channels || []).length ? ' · ' + d.channels.slice(0, 4).map((x) => esc(x.name)).join('، ') : ''}</div></div>
      <div class="nrow">${d.code.startsWith('u_') || d.code === 'ind' ? `<button class="pill" data-act="domain" data-d="${esc(d.code)}">فيديوهاتو برك</button><button class="pill" data-act="dom-act" data-a="refresh" data-d="${esc(d.code)}">حدّث المصادر</button><button class="pill" data-act="dom-act" data-a="${d.paused ? 'resume' : 'pause'}" data-d="${esc(d.code)}">${d.paused ? 'شغّل' : 'وقّف مؤقتا'}</button>${d.code.startsWith('u_') ? `<button class="pill" data-act="dom-act" data-a="delete" data-d="${esc(d.code)}">حذف</button>` : ''}` : ''}</div></div>`).join('')}` : ''}`;
  openSheet(S.tab === 'news' ? 'مجالات الأخبار' : 'المجالات', html, 'domains');
  clearInterval(S.timers.dom);
  if (custom.some((d) => (d.status === 'searching' || d.status === 'loading'))) S.timers.dom = setInterval(async () => {
    if (S.sheet !== 'domains') return clearInterval(S.timers.dom);
    try { const cs = (await api('/api/domains')).custom || []; if (!cs.some((d) => (d.status === 'searching' || d.status === 'loading'))) { clearInterval(S.timers.dom); S.meta = await api('/api/meta'); S.meta.domains.forEach(([k, n]) => (DOM_AR[k] = n)); await loadFeeds(); toast('المجال واجد ✓'); renderAll(); openDomains(); } } catch {}
  }, 4000);
}
// ---------- إدارة المجالات والمصادر (Issue #2 / P1، خلف الدخول) ----------
async function mgmt(path, body) {
  try { return await api(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch (e) {
    const st = e && e.status;
    if (st === 403) { S.meta.authed = false; openLogin('الدخول انتهى، دخّل كلمة السر.'); }
    else if (st === 503) toast('التخزين طايح، ما تحفظش. عاود بعد شوية');
    else if (e && e.body && typeof e.body.message === 'string') toast(e.body.message.slice(0, 160));
    else if (st === 409) toast(e && e.body && e.body.error === 'duplicate' ? 'هذا الفيديو راهو مزيود من قبل' : e && e.body && e.body.error === 'full' ? 'وصلت للحد الأقصى تاع الروابط' : 'ما ينفعش دركا');
    else if (st === 429) toast('بزاف طلبات، استنى دقيقة');
    else toast('ما تسجلش، راجع المدخلات');
    return null;
  }
}
async function reloadMeta() {
  S.meta = await api('/api/meta'); S.meta.domains.forEach(([k, n]) => (DOM_AR[k] = n));
  if (S.domain !== 'all' && !S.meta.domains.some(([k]) => k === S.domain)) S.domain = 'all';
  S._domDirty = true;
}
async function openManage() {
  if (!S.meta.authed) { openSheet('إدارة المجالات', '<p class="note">إدارة المجالات والمصادر تحتاج دخول بكلمة السر.</p><button class="btn red" data-act="login">دخول</button>', 'dmanage'); return; }
  try { const r = await api('/api/domains'); S.man = r.managed || []; S.manKw = Object.fromEntries((r.custom || []).map((d) => [d.code, d.keywords || []])); }
  catch { toast('ما قدرناش نجيبو المجالات'); return; }
  S.manEdit = null; renderManage(true);
}
function renderManage(fresh) {
  const keep = fresh ? 0 : $('#sheet-body').scrollTop;
  const rows = S.man.map((d, i) => {
    const n = esc(d.name); const c = esc(d.code);
    if (S.manEdit === d.code) return `<div class="mrow edit"><label class="note" for="dm-name">الاسم</label><input id="dm-name" class="search-in" maxlength="80" value="${n}">
      ${d.core ? '' : `<label class="note" for="dm-kw">كلمات إضافية بالإنجليزية (فاصلة بيناتهم)</label><input id="dm-kw" class="search-in" value="${esc((S.manKw[d.code] || []).join(', '))}">`}
      <div class="nrow"><button class="btn red" data-act="dm-save" data-d="${c}">حفظ</button><button class="btn" data-act="dm-cancel">إلغاء</button>${d.core ? `<button class="pill" data-act="dm-reset-name" data-d="${c}">رجّع الاسم الأصلي</button>` : ''}</div></div>`;
    const badges = `${d.core ? '<span class="badge">أساسي</span>' : ''}${d.paused ? '<span class="badge">موقوف</span>' : ''}${d.archived ? '<span class="badge warn">مؤرشف</span>' : ''}`;
    const sub = `${d.sources} مصدر${d.muted ? ' · ' + d.muted + ' مكتوم' : ''}${d.removed ? ' · ' + d.removed + ' محذوف' : ''}`;
    return `<div class="mrow ${d.archived ? 'arch' : ''}"><div class="mname"><b>${n}</b> ${badges}<div class="note">${sub}</div></div>
      <div class="nrow">
        <button class="pill ib" data-act="dm-up" data-d="${c}" aria-label="طلّع ${n} لفوق" ${i === 0 ? 'disabled' : ''}>▲</button>
        <button class="pill ib" data-act="dm-down" data-d="${c}" aria-label="نزّل ${n} لتحت" ${i === S.man.length - 1 ? 'disabled' : ''}>▼</button>
        <button class="pill" data-act="dm-edit" data-d="${c}" aria-label="عدّل ${n}">تعديل</button>
        <button class="pill" data-act="dm-sources" data-d="${c}" aria-label="مصادر ${n}">المصادر</button>
        <button class="pill" data-act="${d.archived ? 'dm-restore' : 'dm-archive'}" data-d="${c}" aria-label="${d.archived ? 'رجّع' : 'أرشف'} ${n}">${d.archived ? 'استرجاع' : 'أرشفة'}</button>
      </div></div>`;
  }).join('');
  openSheet('إدارة المجالات', `<p class="note">رتّب المجالات، بدّل أسماءها، أرشفها (تتخبى من الصفحات وترجع كي تسترجعها)، وتحكّم في مصادر كل مجال. المجالات الأساسية ما تتحذفش، تتأرشف برك.</p>${rows}
    <button class="btn" style="width:100%;margin-top:12px" data-act="reload-domains-sheet">رجوع للمجالات</button>`, 'dmanage');
  $('#sheet-body').scrollTop = keep;
}
async function dmAfter(msg) { await reloadMeta(); try { const r = await api('/api/domains'); S.man = r.managed || []; S.manKw = Object.fromEntries((r.custom || []).map((d) => [d.code, d.keywords || []])); } catch {} if (msg) toast(msg); renderManage(); }
async function dmMove(code, dir) {
  const codes = S.man.map((d) => d.code); const i = codes.indexOf(code); const j = i + dir; if (i < 0 || j < 0 || j >= codes.length) return;
  [codes[i], codes[j]] = [codes[j], codes[i]];
  if (await mgmt('/api/domains', { action: 'reorder', order: codes })) await dmAfter('تبدّل الترتيب');
}
async function dmSave(code, reset) {
  const body = { action: 'edit', code };
  if (reset) body.name = null;
  else {
    const name = (($('#dm-name') || {}).value || '').trim(); if (name.length < 2) { toast('اكتب اسم (حرفين على الأقل)'); return; }
    body.name = name; const kw = $('#dm-kw'); if (kw) body.keywords = kw.value.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
  }
  if (await mgmt('/api/domains', body)) { S.manEdit = null; await dmAfter('تسجل'); }
}
async function dmArchive(code, on) { if (await mgmt('/api/domains', { action: on ? 'archive' : 'restore', code })) await dmAfter(on ? 'تأرشف المجال، تقدر ترجعو' : 'رجع المجال'); }
const SRC_ST = { active: '', muted: 'مكتوم', removed: 'محذوف' };
const DZD = (x) => (x == null ? '—' : Math.round(x).toLocaleString('fr-DZ') + ' دج');
const LAB_F = [['capital', 'رأس المال الأولي (دج)'], ['fixed', 'تكاليف ثابتة شهريا (كراء، أجور…)'], ['price', 'سعر بيع الوحدة'], ['unitCost', 'تكلفة الوحدة (شراء/إنتاج)'], ['units', 'عدد الوحدات المتوقع شهريا']];
async function openLab(t) {
  const tabs = `<div class="nrow" role="tablist">${[['project', 'مشروع'], ['compare', 'مقارنة خيارات'], ['experiment', 'تجربة'], ['progress', 'تطوري']].map(([k, n]) => `<button class="pill ${t === k ? 'on save' : ''}" role="tab" aria-selected="${t === k}" data-act="lab" data-t="${k}">${n}</button>`).join('')}</div>`;
  if (t === 'project') return openSheet('المختبر', `${tabs}${LAB_F.map(([k, n]) => `<label class="note" for="lab-${k}">${n}</label><input id="lab-${k}" class="search-in" inputmode="decimal" dir="ltr" maxlength="15">`).join('')}
    <button class="btn red" style="width:100%;margin-top:10px" data-act="lab-run">احسب</button><div id="lab-out" aria-live="polite"></div>
    <p class="note">حساب تقديري بأرقامك أنت، ما يتسجل والو. ماشي نصيحة مالية ولا وعد بربح، وما فيه حتى فائدة (ربا).</p>`, 'lab');
  if (t === 'experiment') return openSheet('المختبر', `${tabs}<p class="note">قارن نتيجة تجربة بالتوقع: الهدف، واش حققت حتى دركا، الميزانية والمدة. ما يتسجل والو.</p>
    <input id="ex-name" class="search-in" placeholder="التجربة (مثلا: إعلان فيسبوك لكاميرات WiFi)" maxlength="120" aria-label="اسم التجربة">
    <input id="ex-metric" class="search-in" style="margin-top:8px" placeholder="المؤشر (مثلا: عدد الطلبات)" maxlength="80" aria-label="المؤشر">
    ${EX_F.map(([k, n]) => `<label class="note" for="ex-${k}">${n}</label><input id="ex-${k}" class="search-in" inputmode="decimal" dir="ltr" maxlength="15">`).join('')}
    <label class="note"><input type="checkbox" id="ex-lower"> الأقل أحسن (مثلا تكلفة الطلب)</label>
    <button class="btn red" style="width:100%;margin-top:10px" data-act="ex-run">قارن</button><div id="ex-out" aria-live="polite"></div>`, 'lab');
  if (t === 'compare') return openSheet('المختبر', `${tabs}<p class="note">كل خيار في سطر (2 حتى 9). كل معيار في سطر بالشكل «المعيار: الوزن من 0 حتى 10». من بعد عمّر النقاط (0 حتى 10، الأعلى = أحسن؛ للمخاطرة: الأعلى = أقل مخاطرة).</p>
    <textarea id="cmp-o" class="search-in" rows="3" placeholder="مثلا:\nمحل كاميرات\nبيع أونلاين"></textarea>
    <textarea id="cmp-c" class="search-in" rows="3" style="margin-top:8px" placeholder="مثلا:\nالربح المتوقع: 8\nالمخاطرة: 6\nالوقت لي يطلب: 4"></textarea>
    <button class="btn" style="width:100%;margin-top:8px" data-act="lab-cmp">جهّز الجدول</button><div id="cmp-grid"></div><div id="lab-out" aria-live="polite"></div>`, 'lab');
  openSheet('المختبر', `${tabs}<p class="note">نحسبو…</p>`, 'lab');
  let d; try { d = await api('/api/progress'); } catch (e) { $('#sheet-body').innerHTML = tabs + (e && e.status === 403 ? '<p class="note">دخّل كلمة السر باش تشوف تطورك.</p><button class="btn red" data-act="login">دخول</button>' : '<p class="note">ما قدرناش نجيبو الأرقام.</p>'); return; }
  const T = d.totals; const max = Math.max(1, ...d.weeks.map((w) => w.idea + w.applicable + w.save + w.complete));
  $('#sheet-body').innerHTML = `${tabs}<div class="set"><div>آخر 8 أسابيع<small>${T.ideas} فكرة مشروع · ${T.applicable} قابل للتطبيق · ${T.saves} حفظ · ${T.completes} كملتهم · ${T.likes} عجبني · ${T.dislikes} ماعجبنيش</small></div></div>
    <div class="bars" role="img" aria-label="نشاطك المفيد كل أسبوع">${d.weeks.map((w) => { const v = w.idea + w.applicable + w.save + w.complete; return `<div class="bar" title="${esc(w.weekStart)}: ${v}"><i style="height:${Math.round((v / max) * 100)}%"></i><small>${esc(w.weekStart.slice(5))}</small></div>`; }).join('')}</div>
    <h3 class="sh">وين جات الفايدة (آخر 30 يوم)</h3><p class="note">${d.topDomains30d.length ? d.topDomains30d.map(([k, n]) => esc((S.meta.domains.find(([c]) => c === k) || [k, k])[1]) + ' ' + n).join(' · ') : '—'}</p><p class="note">${esc(d.note)}</p>`;
}
const pct = (n) => n == null ? 'جديد' : (n > 0 ? '+' : '') + n + '%';
const authErr = (e, what) => { if (e && e.status === 403) { S.meta.authed = false; openLogin('دخّل كلمة السر باش تشوف ' + what + '.'); } else toast('ما قدرناش نجيبو ' + what); };
const PJ_L = [['goals', 'الأهداف'], ['challenges', 'التحديات'], ['opportunities', 'الفرص'], ['decisions', 'القرارات']];
const PJ_ERR = { name: 'حط اسم', dup: 'المشروع موجود', full: 'وصلت الحد', text: 'اكتب حاجة', kpi: 'المؤشر: اسم + هدف (ماشي 0) + القيمة الحالية', item: 'ما لقيناهش', id: 'ما لقيناهش' };
async function pjCall(body) {
  try { return await api('/api/projects', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch (e) { toast(e && e.body && PJ_ERR[e.body.error] ? PJ_ERR[e.body.error] : e && e.status === 403 ? 'دخّل كلمة السر' : 'ما تسجلش'); return null; }
}
async function openProjects(open, data) { // ملفات المشاريع والأهداف (F-25/F-21) — تظهر غير كي تتفعّل في السيرفر
  let d = data; if (!d) { try { d = await api('/api/projects'); } catch (e) { if (e && e.status === 404) return toast('هاذ الميزة مطفية حتى تختار وين تتخزن'); return authErr(e, 'المشاريع'); } }
  S._pjOpen = open || S._pjOpen || null;
  const missing = d.templates.filter((t) => !d.projects.some((p) => p.name === t));
  const pct = (x) => (x == null ? '—' : x + '%');
  const body = d.projects.map((p) => {
    const g = p.progress; const isOpen = S._pjOpen === p.id;
    return `<div class="mrow"><div class="mname"><b>${esc(p.name)}</b><div class="note">التقدم: ${pct(g.overallPct)} · مهام ${pct(g.tasksPct)} · مؤشرات ${pct(g.kpisPct)}</div></div>
      <div class="nrow"><button class="pill" data-act="pj-open" data-id="${esc(p.id)}" aria-expanded="${isOpen}">${isOpen ? 'سكّر' : 'افتح'}</button><button class="pill" data-act="pj-del" data-id="${esc(p.id)}" aria-label="احذف ${esc(p.name)}">حذف</button></div></div>
      ${isOpen ? `<div class="pj">${PJ_L.map(([k, n]) => `<h3 class="sh">${n}</h3>${p[k].map((x) => `<div class="set"><div dir="auto">${esc(x.text)}</div><button class="pill" data-act="pj-rm" data-id="${esc(p.id)}" data-l="${k}" data-i="${esc(x.id)}" aria-label="نحّي">✕</button></div>`).join('')}<div class="nrow"><input class="search-in" id="pj-${k}" maxlength="300" placeholder="زيد…" aria-label="زيد ${n}"><button class="pill" data-act="pj-add" data-id="${esc(p.id)}" data-l="${k}">زيد</button></div>`).join('')}
        <h3 class="sh">المهام</h3>${p.tasks.map((t) => `<div class="set"><label><input type="checkbox" data-act="pj-tg" data-id="${esc(p.id)}" data-i="${esc(t.id)}" ${t.done ? 'checked' : ''}> <span dir="auto">${esc(t.text)}</span></label><button class="pill" data-act="pj-rm" data-id="${esc(p.id)}" data-l="tasks" data-i="${esc(t.id)}" aria-label="نحّي">✕</button></div>`).join('')}<div class="nrow"><input class="search-in" id="pj-task" maxlength="300" placeholder="مهمة جديدة" aria-label="مهمة جديدة"><button class="pill" data-act="pj-task" data-id="${esc(p.id)}">زيد</button></div>
        <h3 class="sh">المؤشرات</h3>${p.kpis.map((k) => `<div class="set"><div>${esc(k.name)}<small dir="ltr">${+k.current} / ${+k.target}</small></div><button class="pill" data-act="pj-rm" data-id="${esc(p.id)}" data-l="kpis" data-i="${esc(k.id)}" aria-label="نحّي">✕</button></div>`).join('')}
        <div class="nrow"><input class="search-in" id="pj-kn" maxlength="60" placeholder="المؤشر" aria-label="اسم المؤشر"><input class="search-in" id="pj-kt" inputmode="decimal" dir="ltr" maxlength="15" placeholder="الهدف" aria-label="الهدف"><input class="search-in" id="pj-kc" inputmode="decimal" dir="ltr" maxlength="15" placeholder="الحالي" aria-label="القيمة الحالية"><button class="pill" data-act="pj-kpi" data-id="${esc(p.id)}">سجّل</button></div></div>` : ''}`;
  }).join('');
  openSheet('المشاريع والأهداف', `${d.persistent ? '' : '<p class="warn">⚠ معاينة: هاذ البيانات ما تتخزنش دائما (تتمسح كي يعاود السيرفر يبدا). التخزين الدائم يستنى قرارك.</p>'}
    ${body || '<p class="note">ما كاين حتى مشروع.</p>'}
    ${missing.length ? `<h3 class="sh">زيد مشروع</h3><div class="nrow">${missing.map((t) => `<button class="pill" data-act="pj-new" data-n="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="nrow"><input class="search-in" id="pj-name" maxlength="60" placeholder="اسم مشروع آخر" aria-label="اسم المشروع"><button class="pill" data-act="pj-new">زيد</button></div>
    <p class="note">التقدم محسوب من المهام المكملة والمؤشرات لي سجلتها أنت برك. ما كاين حتى محتوى مكتوب مسبقا.</p>`, 'projects');
}
async function pjDo(b, body) { const r = await pjCall(body); if (r) openProjects(null, r); }
async function openReport() { // التقرير الأسبوعي (F-11): أرقام من السيرفر محسوبة من أفعالك
  let d; try { d = await api('/api/report'); } catch (e) { return authErr(e, 'التقرير'); }
  const w = d.week, p = d.previous, SIG = { save: 'حفظ', idea: 'فكرة', applicable: 'قابل للتطبيق', complete: 'كملتو', skip: 'فوّتو', share: 'شاركتو', more: 'زيد كيما هذا', less: 'نقّص' };
  openSheet('التقرير الأسبوعي', `<p class="note">من ${esc(algiers(d.from))} حتى ${esc(algiers(d.to))} (الجزائر)</p>
    <table class="lab"><thead><tr><th></th><th>هاذ الأسبوع</th><th>لي فات</th><th>الفرق</th></tr></thead><tbody>
      <tr><td>عجبني</td><td>${+w.likes}</td><td>${+p.likes}</td><td dir="ltr">${pct(d.change.likes)}</td></tr>
      <tr><td>ماعجبنيش</td><td>${+w.dislikes}</td><td>${+p.dislikes}</td><td></td></tr>
      <tr><td>مفيد (فكرة/تطبيق/حفظ)</td><td>${+w.useful}</td><td>${+p.useful}</td><td dir="ltr">${pct(d.change.useful)}</td></tr>
      <tr><td>دقايق مشاهدة</td><td>${+w.watchMinutes}</td><td>${+p.watchMinutes}</td><td dir="ltr">${pct(d.change.watchMinutes)}</td></tr>
      <tr><td>أيام نشطة</td><td>${+w.activeDays}/7</td><td>${+p.activeDays}/7</td><td></td></tr></tbody></table>
    <p class="note">${Object.entries(SIG).map(([k, n]) => `${n} ${+w.signals[k] || 0}`).join(' · ')}${w.completionRate != null ? ` · نسبة الإكمال ${Math.round(w.completionRate * 100)}%` : ''}</p>
    ${d.quality ? `<h3 class="sh">جودة لي تتفرج فيه (قيمة المحتوى /100)</h3><p class="note">لي عجبوك/حفظتهم: ${d.quality.liked ? `${+d.quality.liked.avg} (${+d.quality.liked.n})` : '—'} · لي رفضتهم: ${d.quality.disliked ? `${+d.quality.disliked.avg} (${+d.quality.disliked.n})` : '—'} · وقت المشاهدة على محتوى عالي القيمة: ${d.quality.highValueWatchPct == null ? '—' : +d.quality.highValueWatchPct + '%'}</p>` : ''}
    ${d.topics && d.topics.list.length ? `<h3 class="sh">خريطة المواضيع (آخر ${+d.topics.days} يوم)</h3><table class="lab"><tr><th>الموضوع</th><th>تفاعلت</th><th>رفضت</th><th>في الفيد درك</th></tr>${d.topics.list.slice(0, 12).map((t) => `<tr><td>${t.available > 0 ? `<button class="vchip" data-act="topic" data-k="${esc(t.k)}" data-l="${esc(t.label)}" aria-label="بيّن غير ${esc(t.label)}">${esc(t.label)}</button>` : esc(t.label)}</td><td>${+t.engaged}</td><td>${+t.rejected}</td><td>${+t.available}</td></tr>`).join('')}</table>${d.topics.untouched.length ? `<p class="note">مواضيع كاين منها في الفيد وما تفاعلتش معاها هاذ الشهر: ${d.topics.untouched.map(esc).join('، ')}</p>` : ''}<p class="note">«تفاعلت» = عجبني، حفظ، فكرة، قابل للتطبيق، ولا كملتو. الموضوع محسوب من كلمات العنوان والوصف برك.</p>` : ''}
    <h3 class="sh">وين جات الفايدة</h3><p class="note">${d.topDomains.length ? d.topDomains.map((x) => `${esc(x.name)}: ${+x.useful} مفيد، ${+x.like} 👍، ${+x.dislike} 👎`).join('<br>') : '—'}</p>
    <h3 class="sh">أكثر حسابات فادوك</h3><p class="note">${d.topChannels.length ? d.topChannels.map((x) => `${esc(x.name)} (${+x.useful})`).join(' · ') : '—'}</p>
    <h3 class="sh">اقتراحات (حسب القيمة ثم التكلفة)</h3>${d.suggestions.map((x) => `<div class="set"><div dir="auto">${esc(x.text)}<small>${'★'.repeat(x.value)} · ${x.needsApproval ? 'يحتاج موافقتك' : x.cost === 0 ? '0$' : ''}</small></div></div>`).join('')}
    <h3 class="sh">وظائف ما استعملتهاش</h3>${d.unused.length ? d.unused.map((x) => `<div class="set"><div>${esc(x.name)}<small>${esc(x.hint)}</small></div></div>`).join('') : '<p class="note">استعملت كلش 👍</p>'}
    <p class="note">${esc(d.note)}</p>`, 'report');
}
async function openCost() { // لوحة التكلفة (F-22)
  let d; try { d = await api('/api/cost'); } catch (e) { return authErr(e, 'التكاليف'); }
  const b = d.budget; const by = Object.entries(b.byService || {});
  openSheet('التكاليف', `<div class="set"><div>هاذ الشهر (${esc(b.month)})<small>${b.known === false ? 'العدّاد ما جاوبش دركا' : `مصروف: ${(+b.spentUsd).toFixed(2)}$ من سقف ${(+b.capUsd).toFixed(2)}$`}</small></div>${b.freeOnly ? '<span class="badge">مجاني برك</span>' : ''}</div>
    ${by.length ? `<p class="note">${by.map(([k, v]) => `${esc(k)}: ${(+v).toFixed(3)}$`).join(' · ')}</p>` : ''}
    <p class="note">${esc(d.note)}</p>
    <h3 class="sh">الخدمات</h3>${d.services.map((x) => `<div class="set"><div>${esc(x.name)}<small>${esc(x.note)}</small></div><span class="badge"${x.status === 'off' ? ' style="opacity:.6"' : ''}>${esc(x.plan)}</span></div>`).join('')}`, 'cost');
}
const EX_F = [['target', 'الهدف (قيمة المؤشر في آخر المدة)'], ['actual', 'المحقق حتى دركا'], ['budget', 'الميزانية (دج)'], ['spent', 'المصروف حتى دركا (دج)'], ['days', 'مدة التجربة (أيام)'], ['elapsed', 'الأيام لي فاتو'], ['stopBelowPct', 'شرط الإيقاف: % من المتوقع (افتراضي 50)']];
const EX_V = { continue: ['✅ كمّل', 'النتيجة في الطريق أو فوق المتوقع'], watch: ['👀 راقب', 'تحت المتوقع شوية، ما وصلتش لشرط الإيقاف'], stop: ['⛔ وقّف', ''], success: ['🎯 نجحت', 'وصلت الهدف'], fail: ['✖ ما نجحتش', 'المدة كملت والهدف ما توصلش'] };
async function exRun() {
  const body = { kind: 'experiment', name: $('#ex-name').value, metric: $('#ex-metric').value, higherIsBetter: !$('#ex-lower').checked };
  for (const [k] of EX_F) body[k] = ($('#ex-' + k).value || '').replace(/[\s,]/g, '');
  if (body.stopBelowPct === '') delete body.stopBelowPct;
  let r; try { r = await api('/api/lab', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch (e) { $('#ex-out').innerHTML = `<p class="warn">${e && e.status === 403 ? 'دخّل كلمة السر' : 'راجع الأرقام (أرقام موجبة، والأيام لي فاتو ما يفوتوش المدة)'}</p>`; return; }
  const [v, why] = EX_V[r.verdict] || [r.verdict, ''];
  $('#ex-out').innerHTML = `<div class="set"><div><b>${v}</b><small>${esc(r.reasons.length ? r.reasons.join(' · ') : why)}</small></div></div>
    <table class="lab"><tbody><tr><td>المحقق من الهدف</td><td>${r.achievedPct == null ? '—' : r.achievedPct + '%'}</td></tr><tr><td>المتوقع عند هاذ الوقت</td><td>${r.expectedPct}%</td></tr><tr><td>الفرق</td><td dir="ltr">${r.gapPct == null ? '—' : (r.gapPct > 0 ? '+' : '') + r.gapPct + '%'}</td></tr><tr><td>الميزانية المصروفة</td><td>${r.budgetPct == null ? '—' : r.budgetPct + '%'}</td></tr><tr><td>الباقي</td><td dir="ltr">${DZD(r.remainingBudget)}</td></tr></tbody></table><p class="note">${esc(r.note)}</p>`;
}
async function labRun() {
  const body = { kind: 'project' }; for (const [k] of LAB_F) body[k] = ($('#lab-' + k).value || '').replace(/[\s,]/g, '');
  let r; try { r = await api('/api/lab', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch (e) { $('#lab-out').innerHTML = `<p class="warn">${e && e.status === 403 ? 'دخّل كلمة السر' : 'راجع الأرقام (أرقام موجبة برك)'}</p>`; return; }
  const N = { base: 'العادي', salesDown50: 'مبيعات −50%', costsUp30: 'تكاليف +30%', worst: 'الأسوأ (الزوج)' };
  $('#lab-out').innerHTML = `${r.warnings.map((w) => `<div class="warn">⚠ ${esc(w)}</div>`).join('')}<table class="lab"><thead><tr><th>السيناريو</th><th>الربح الشهري</th><th>التعادل</th><th>الاسترداد</th></tr></thead><tbody>${Object.entries(r.scenarios).map(([k, x]) => `<tr><td>${N[k]}</td><td dir="ltr">${DZD(x.monthlyProfit)}</td><td>${x.breakEvenUnits == null ? 'مستحيل' : x.breakEvenUnits + ' وحدة'}</td><td>${x.paybackMonths == null ? 'ما يسترجعش' : x.paybackMonths + ' شهر'}</td></tr>`).join('')}</tbody></table><p class="note">هامش الوحدة: ${DZD(r.scenarios.base.margin)} (${r.scenarios.base.marginPct ?? '—'}%) · هامش الأمان: ${r.scenarios.base.safetyPct ?? '—'}%. ${esc(r.note)}</p>`;
}
function labCompare() {
  const O = ($('#cmp-o').value || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const C = ($('#cmp-c').value || '').split('\n').map((x) => x.trim()).filter(Boolean).map((l) => { const m = l.match(/^(.+?)[:：]\s*(\d+(?:\.\d+)?)$/); return m ? { name: m[1].trim(), weight: +m[2] } : { name: l, weight: 5 }; });
  if (O.length < 2 || O.length > 9 || !C.length || C.length > 10) return toast('لازم 2–9 خيارات و1–10 معايير');
  S._cmp = { O, C };
  $('#cmp-grid').innerHTML = `<div class="cmpw"><table class="lab"><thead><tr><th>الخيار</th>${C.map((c) => `<th>${esc(c.name)} <small>(${c.weight})</small></th>`).join('')}</tr></thead><tbody>${O.map((o, i) => `<tr><td>${esc(o)}</td>${C.map((c, j) => `<td><input class="cmp-in" id="cmp-${i}-${j}" inputmode="decimal" maxlength="4" value="5" aria-label="${esc(o)} — ${esc(c.name)}"></td>`).join('')}</tr>`).join('')}</tbody></table></div><button class="btn red" style="width:100%;margin-top:8px" data-act="lab-run-cmp">قارن</button>`;
}
async function labRunCmp() {
  const { O, C } = S._cmp || {}; if (!O) return;
  const body = { kind: 'compare', criteria: C, options: O.map((name, i) => ({ name, scores: C.map((_, j) => +($('#cmp-' + i + '-' + j).value || 0)) })) };
  let r; try { r = await api('/api/lab', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch (e) { $('#lab-out').innerHTML = '<p class="warn">راجع المدخلات (النقاط من 0 حتى 10)</p>'; return; }
  $('#lab-out').innerHTML = `<ol class="rank">${r.ranked.map((x) => `<li><b>${esc(x.name)}</b> — ${x.score}/100</li>`).join('')}</ol><p class="note">${r.robust ? 'النتيجة ثابتة: حتى إذا نحّينا أي معيار، الأول يبقى الأول.' : 'النتيجة حساسة: ' + r.flips.map((f) => `بلا «${esc(f.without)}» يولّي «${esc(f.winner)}» الأول`).join('، ')}. ${esc(r.note)}</p>`;
}
async function openMyData() {
  let r; try { r = await api('/api/backups'); } catch (e) { if (e && e.status === 403) { S.meta.authed = false; openLogin('دخّل كلمة السر.'); } else toast('ما قدرناش نجيبو البيانات'); return; }
  openSheet('بياناتي', `<p class="note">كل بياناتك تتخزن في التخزين الدائم تاعك برك (ماشي في المستودع). تقدر تنزّلها، ترجع لنسخة قديمة، ولا تحذفها نهائيا.</p>
    <a class="btn red" style="display:block;text-align:center;width:100%" href="/api/export" download>⬇ نزّل نسخة من بياناتي (JSON)</a>
    <h3 class="sh">النسخ الاحتياطية (${r.list.length}/10)</h3>${r.list.length ? r.list.map((x) => `<div class="set"><div>${esc(algiers(x.at))} (الجزائر)<small>${+x.votes || 0} تصويت · ${+x.signals || 0} إشارة</small></div><button class="pill" data-act="restore" data-k="${esc(x.key)}" aria-label="استرجع نسخة ${esc(algiers(x.at))}">استرجاع</button></div>`).join('') : '<p class="note">ما كاش نسخ. تتعمل وحدها كي تعيد ضبط الخوارزمية أو تسترجع.</p>'}
    <button class="btn" style="width:100%;margin-top:14px;border-color:var(--red);color:var(--red)" data-act="forget">🗑 احذف ذاكرة التعلم نهائيا</button>`, 'mydata');
}
const SO_ST = { verified: '✓ متحقق منه، يظهر في الفيد', unverified: 'ما قدرناش نتحقق منو آليا، ما يظهرش', unavailable: 'الفيديو مش متاح (محذوف أو خاص)', mismatch: 'الرابط ما يطابقش صاحب الفيديو', error: 'فشل التحقق، عاود من بعد', pending: 'في الانتظار' };
async function openSocial() {
  let r; try { r = await api('/api/social'); } catch (e) { if (e && e.status === 403) { S.meta.authed = false; openLogin('دخّل كلمة السر باش تدير الروابط.'); } else toast('ما قدرناش نجيبو الروابط'); return; }
  const dn = (c) => (S.meta.domains.find(([k]) => k === c) || [c, c])[1];
  const rows = r.items.map((x) => `<div class="mrow ${x.status !== 'verified' ? 'arch' : ''}"><div class="mname"><b dir="auto">${esc(PLAT[x.platform] || x.platform)} · ${esc(x.title || (x.meta && x.meta.title) || x.account || x.id)}</b>
      <div class="note">${esc(dn(x.domain))} · ${esc(SO_ST[x.status] || x.status)}</div><a class="note" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" dir="ltr">${esc(x.url)}</a></div>
      <div class="nrow"><button class="pill" data-act="so-chk" data-k="${esc(x.key)}" aria-label="عاود التحقق">عاود التحقق</button><button class="pill" data-act="so-del" data-k="${esc(x.key)}" aria-label="احذف الرابط">حذف</button></div></div>`).join('');
  openSheet('روابط المنصات', `<p class="note">زيد رابط فيديو <b>عام</b> كامل (ماشي مختصر). نتحققو من TikTok عبر oEmbed الرسمي؛ Instagram وFacebook يحتاجو مفتاح تطبيق Meta، داك علاه يتسجلو بصح <b>ما يظهروش في الفيد</b> حتى نقدرو نتحققو منهم. ما نسجلوش حتى بيانات شخصية، وما ندخلوش لحتى حساب.</p>
    <input id="so-url" class="search-in" dir="ltr" placeholder="https://www.tiktok.com/@…/video/…" maxlength="500" aria-label="رابط الفيديو">
    <select id="so-dom" class="search-in" style="margin-top:8px" aria-label="المجال">${S.meta.domains.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</select>
    <input id="so-title" class="search-in" style="margin-top:8px" placeholder="عنوان قصير (اختياري)" maxlength="200" aria-label="العنوان">
    <input id="so-note" class="search-in" style="margin-top:8px" placeholder="علاش يفيدك؟ (اختياري)" maxlength="300" aria-label="ملاحظة">
    <button class="btn red" style="width:100%;margin-top:8px" data-act="so-add">زيد الرابط</button><p id="so-err" class="warn" role="alert" aria-live="assertive"></p>
    <h3 class="sh">الروابط (${r.items.length}/${r.max})</h3>${rows || '<p class="note">ما زال ما زدت حتى رابط.</p>'}
    <h3 class="sh">🤖 فيديوهات اختارها البوت</h3><p class="note">${r.bot ? `${+r.bot.count || 0} فيديو عام، تحققت من الرابط والحساب والتاريخ قبل ما نزيدو${r.bot.feedAt ? ` (آخر جلب: ${esc(algiers(r.bot.feedAt))} الجزائر)` : ''}.` : ''} تبانلك انت برك في الفيد، وتقدر تصوّت عليهم كيما العادة.</p>
    <p class="note">في الفيد: ما نقيسوش الإكمال ولا نسبة المشاهدة لهاذ المنصات (المشغّل ما يعطيهاش)، نحسبو غير مدة الفتح وتقييمك.</p>`, 'social');
}
async function soAdd() {
  const url = ($('#so-url').value || '').trim(); if (!url) return toast('حط الرابط');
  const shortHost = (() => { try { return /^(vm|vt)\.tiktok\.com$|^fb\.watch$|^(www\.)?instagr\.am$/i.test(new URL(url).hostname); } catch { return false; } })();
  if (shortHost) { $('#so-err').textContent = 'هذا رابط مختصر: حلّو في المتصفح وانسخ الرابط الكامل (فيه /video/ أو /reel/). ما نتبعوش التحويلات لأسباب أمنية.'; return; }
  $('#so-err').textContent = '';
  const r = await mgmt('/api/social', { action: 'add', url, domain: $('#so-dom').value, title: $('#so-title').value, note: $('#so-note').value });
  if (r) { toast(SO_ST[(r.item || {}).status] || 'تزاد'); S._dirty = true; openSocial(); }
}
const WT_KEYS = [['interest', 'اهتمامك'], ['value', 'القيمة'], ['goals', 'أهدافك'], ['cred', 'المصداقية'], ['fresh', 'الحداثة']];
const TRUST_AR = { high: 'موثوق', normal: 'عادي', low: 'ضعيف الثقة' };
const actTxt = (a) => !a || a.state === 'unknown' ? 'النشاط: ما نعرفوش بعد' : a.state === 'dormant' ? `خامل: آخر فيديو قبل ${a.days} يوم` : a.days < 1 ? 'نشط: نشر فيديو اليوم' : `نشط: آخر فيديو قبل ${a.days} يوم`;
async function openSources(code) {
  let r; try { r = await api('/api/sources?domain=' + encodeURIComponent(code)); } catch (e) { if (e && e.status === 403) { S.meta.authed = false; openLogin('الدخول انتهى، دخّل كلمة السر.'); } else toast('ما قدرناش نجيبو المصادر'); return; }
  const rows = r.sources.map((x) => {
    const n = esc(x.name); const c = esc(x.channelId); const d = esc(code); const nm = esc(x.name);
    const btn = (a, t, label) => `<button class="pill" data-act="src-act" data-d="${d}" data-c="${c}" data-a="${a}" data-n="${nm}" aria-label="${label} ${n}">${t}</button>`;
    return `<div class="mrow ${x.status !== 'active' ? 'arch' : ''}"><div class="mname"><b dir="auto">${n}</b> ${x.status !== 'active' ? `<span class="badge warn">${SRC_ST[x.status]}</span>` : ''}${x.activity && x.activity.state === 'dormant' ? '<span class="badge warn">خامل</span>' : ''}${x.trust && x.trust !== 'normal' ? `<span class="badge">${TRUST_AR[x.trust]}</span>` : ''}<div class="note">${x.origin === 'catalog' ? 'من الكتالوج' : 'مصدر مكتشف'} · ${esc(actTxt(x.activity))}</div></div>
      <div class="nrow">${x.status === 'removed' ? btn('restore', 'استرجاع', 'استرجع') : `${btn(x.status === 'muted' ? 'unmute' : 'mute', x.status === 'muted' ? 'ألغِ الكتم' : 'اكتم', x.status === 'muted' ? 'ألغِ كتم' : 'اكتم')}${btn('remove', 'حذف', 'احذف')}`}</div>
      <div class="nrow" role="group" aria-label="درجة الثقة في ${n}">${['high', 'normal', 'low'].map((g) => `<button class="pill ${(x.trust || 'normal') === g ? 'on save' : ''}" data-act="src-trust" data-d="${d}" data-c="${c}" data-g="${g}" aria-pressed="${(x.trust || 'normal') === g}" aria-label="ثقة ${TRUST_AR[g]} ${n}">${TRUST_AR[g]}</button>`).join('')}</div></div>`;
  }).join('');
  openSheet('مصادر: ' + r.name, `<p class="note">الكتم يخبّي فيديوهات المصدر من الصفحات وتقدر ترجعها. درجة الثقة تأثر على الترتيب عندك برك (موثوق يطلع، ضعيف ينزل). «خامل» = ما نشرش فيديو أكثر من ${r.dormantDays || 60} يوم. الحذف يوقّف المصدر نهائيا لهذا المجال (تقدر تسترجعو من هنا).</p>${rows || '<p class="note">ما كاش مصادر يوتيوب مسجلة لهذا المجال (الأخبار تجي من مواقع، ماشي من قنوات).</p>'}
    <button class="btn" style="width:100%;margin-top:12px" data-act="manage-domains">رجوع للإدارة</button>`, 'dsources');
}
async function srcAct(code, ch, a, name) {
  if (a === 'remove' && !confirm('نحذفو المصدر "' + name + '" من هذا المجال؟ تقدر تسترجعو من بعد.')) return;
  if (await mgmt('/api/sources', { action: a, code, channelId: ch })) { S._domDirty = true; toast(a === 'mute' ? 'تكتم المصدر' : a === 'unmute' ? 'رجع المصدر' : a === 'remove' ? 'تحذف المصدر' : 'تسترجع المصدر'); await openSources(code); }
}
async function openSmart() {
  openSheet('ذكاء التوصيات', '<p class="note">نحسبو…</p>', 'smart');
  let d; try { const k = storedKey(); d = await api('/api/insights', { credentials: 'same-origin', headers: needKey() && k ? { 'x-vote-key': k } : {} }); } catch (e) { $('#sheet-body').innerHTML = e && e.status === 403 ? '<p class="note">دخّل كلمة السر باش تشوف واش تعلّم التطبيق عليك.</p><button class="btn red" data-act="login">دخول</button>' : '<p class="note">ما قدرتش نجيب المعطيات دركا.</p>'; return; }
  S._ins = d;
  const list = (a) => a && a.length ? a.map((x) => esc(x.name)).join('، ') : '—';
  const sat = d.satisfaction || {};
  const prio = d.priority || {};
  $('#sheet-body').innerHTML = `
    <div class="set"><div>رضاك على التوصيات<small>آخر 30 يوم: ${sat.likes || 0} عجبني · ${sat.dislikes || 0} ماعجبنيش · ${sat.completes || 0} كملتهم · ${sat.skips || 0} فوّتهم</small></div><b style="font-size:20px">${sat.rate == null ? '—' : Math.round(sat.rate * 100) + '%'}</b></div>
    <h3 class="sh">المجالات لي تهمك (تطور الاهتمام)</h3>
    <div class="note">آخر 24 ساعة: ${list(d.topDomains.day)}<br>هذا الأسبوع: ${list(d.topDomains.week)}<br>هذا الشهر: ${list(d.topDomains.month)}<br>على المدى الطويل: ${list(d.topDomains.long)}</div>
    <h3 class="sh">الحسابات المفضلة</h3><div class="note">${list(d.favoriteChannels)}</div>
    <h3 class="sh">الحسابات المحظورة</h3>${d.blocked.length ? d.blocked.map((b) => `<div class="set"><div>${esc((d.blockedNames || {})[b.channel] || b.name)}</div><button class="btn" data-act="unblock" data-c="${esc(b.channel)}">رفع الحظر</button></div>`).join('') : '<div class="note">—</div>'}
    <h3 class="sh">مواضيع نقصتها</h3><div class="note">${(d.negativeTopics || []).length ? d.negativeTopics.map(esc).join('، ') : '—'}${(d.excludedTopics || []).map((t) => ` <button class="pill" data-act="incl" data-t="${esc(t)}">${esc(t)} ✕</button>`).join('')}</div>
    <h3 class="sh">أسباب الرفض</h3><div class="note">${Object.entries(d.reasons || {}).map(([k, v]) => `${esc((REASONS.find((r) => r[0] === k) || [k, k === 'none' ? 'بلا سبب' : k])[1])}: ${v}`).join(' · ') || '—'}${d.shallowAversion ? `<br>رفضك للمحتوى السطحي: ${Math.round(d.shallowAversion * 100)}% (نعطيو وزن أكبر للعمق)` : ''}</div>
    <h3 class="sh">الوضعية</h3><div class="nrow">${Object.entries(d.modes).map(([k, n]) => `<button class="pill ${d.mode === k ? 'on save' : ''}" data-act="mode" data-m="${k}">${esc(n)}</button>`).join('')}</div>
    <h3 class="sh">المنصات في الفيد</h3><div class="nrow">${[['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['facebook', 'Facebook']].map(([p, n]) => { const on = !(d.platformsOff || []).includes(p); return `<button class="pill ${on ? 'on save' : ''}" data-act="plat" data-p="${p}" aria-pressed="${on}">${n}</button>`; }).join('')}</div>
    <h3 class="sh">أوزان الترتيب${d.weights.rankingCustom ? ' <span class="badge">معدّلة</span>' : ''}</h3>${WT_KEYS.map(([k, n]) => { const v = d.weights.ranking[k] || 0; return `<div class="set"><div>${n}</div><div class="nrow" style="margin:0"><button class="pill" data-act="wt" data-k="${k}" data-v="-0.05" aria-label="نقص وزن ${n}">−</button><b style="min-width:40px;text-align:center">${Math.round(v * 100)}%</b><button class="pill" data-act="wt" data-k="${k}" data-v="0.05" aria-label="زيد وزن ${n}">+</button></div></div>`; }).join('')}${d.weights.rankingCustom ? '<button class="pill" data-act="wt-reset" style="margin-top:6px">رجّع الأوزان الافتراضية</button>' : ''}
    <h3 class="sh">أولويات المجالات</h3>${d.domains.map(([k, n]) => `<div class="set"><div>${esc(n)}</div><div class="nrow" style="margin:0"><button class="pill" data-act="prio" data-d="${k}" data-v="${Math.max(-2, (prio[k] || 0) - 1)}" aria-label="نقص أولوية ${esc(n)}">−</button><b style="min-width:26px;text-align:center">${prio[k] > 0 ? '+' : ''}${prio[k] || 0}</b><button class="pill" data-act="prio" data-d="${k}" data-v="${Math.min(2, (prio[k] || 0) + 1)}" aria-label="زيد أولوية ${esc(n)}">+</button></div></div>`).join('')}
    <h3 class="sh">كيفاش نختارو</h3><p class="note">الترتيب: ${WT_KEYS.map(([k, n]) => n + ' ' + Math.round((d.weights.ranking[k] || 0) * 100) + '%').join(' · ')}، ناقص عقوبات (سطحي، مكرر، مبالغة).<br>الخلطة: ${Math.round(d.weights.mix.matched * 100)}% مطابق · ${Math.round(d.weights.mix.related * 100)}% مرتبط · ${Math.round(d.weights.mix.discovery * 100)}% اكتشاف · ${Math.round(d.weights.mix.test * 100)}% تجربة.<br>النقاط: فكرة مشروع +30 · المزيد +25 · حفظ +20 · عجبني +15 · إعادة +8 · كمّلتو +5 · تفويت −3 · ماعجبنيش −20 · سطحي −25 · غير موثوق −40 · حظر = استبعاد.<br>الذاكرة: 24 ساعة، أسبوع، شهر، وطويلة المدى. المجالات الأساسية ما تتنساش بسبب اهتمام مؤقت.<br>التخزين: ${d.store === 'upstash' ? 'دائم (Upstash)' : 'محلي'} · ${d.totals.votes} تصويت · ${d.totals.signals} إشارة</p>
    <button class="btn" style="width:100%;margin-top:8px;border-color:var(--red);color:var(--red)" data-act="reset">إعادة ضبط الخوارزمية</button>
    <button class="btn" style="width:100%;margin-top:8px" data-act="mydata">📦 بياناتي: تصدير، نسخ احتياطية، حذف</button>`;
}
function rowHTML(x, extra = '') {
  const yt = x.platform === 'youtube';
  return `<div class="row" data-act="jump" data-k="${esc(x.key)}" role="button">${yt ? `<img loading="lazy" src="https://i.ytimg.com/vi/${esc(x.id)}/mqdefault.jpg" alt="">` : `<img alt="" style="display:grid">`}<div><div class="t" dir="auto">${esc(x.title)}</div><div class="m">${esc(x.channel || x.account || x.source || '')} · ${esc(DOM_AR[x.domain] || '')} · ${esc(ago(x.published))}</div></div>${extra}</div>`;
}
function openSaved() {
  openSheet(`المحفوظات (${S.saved.length})`, S.saved.length ? S.saved.map((x) => rowHTML(x, `<button class="x" data-act="unsave" data-k="${esc(x.key)}" aria-label="نحّي">✕</button>`)).join('') : '<p class="note">ما حفظت والو مازال. اضغط «حفظ» على أي فيديو ولا خبر.</p>', 'saved');
}
function openNew() {
  const nv = S.items.videos.filter(isNew), nn = S.items.news.filter(isNew);
  const head = S.since ? `جديد من آخر زيارة (${esc(algiers(new Date(S.since).toISOString()))} الجزائر)` : 'أول زيارة: كلش جديد';
  openSheet('الجديد', `<p class="note">${head}</p>${nv.length ? `<h3 style="font-size:15px">فيديوهات (${nv.length})</h3>` + nv.slice(0, 40).map((x) => rowHTML(x)).join('') : ''}${nn.length ? `<h3 style="font-size:15px">أخبار (${nn.length})</h3>` + nn.slice(0, 40).map((x) => rowHTML(x)).join('') : ''}${!nv.length && !nn.length ? '<p class="note">ما كاين والو جديد من آخر مرة.</p>' : ''}`);
}
function openSearch() {
  openSheet('بحث', `<input id="q" class="search-in" type="search" placeholder="ابحث في العناوين والقنوات…" autocomplete="off" enterkeyhint="search"><div id="qres"></div>`, 'search');
  const q = $('#q'); setTimeout(() => q.focus(), 250);
  q.addEventListener('input', () => {
    const s = q.value.trim().toLowerCase(); if (s.length < 2) { $('#qres').innerHTML = ''; return; }
    const r = allItems().filter((x) => (x.title + ' ' + (x.channel || x.account || x.source || '') + ' ' + (DOM_AR[x.domain] || '')).toLowerCase().includes(s)).slice(0, 40);
    $('#qres').innerHTML = r.length ? r.map((x) => rowHTML(x)).join('') : '<p class="note">ما لقيت والو.</p>';
  });
}
function openSettings() {
  const need = S.meta && S.meta.votesNeedKey; const has = !!storedKey(); const li = !!(S.meta && S.meta.authed);
  openSheet('إعدادات', `
    ${S.meta && S.meta.login ? `<div class="set"><div>الحساب<small>${li ? 'داخل بكلمة السر ✓' : 'ماكش داخل'}</small></div>${li ? '<button class="btn" data-act="logout">خروج</button>' : '<button class="btn red" data-act="login">دخول</button>'}</div>` : ''}
    <div class="set"><div>التالي وحدو كي يكمل الفيديو</div><label class="sw"><input type="checkbox" data-set="autoNext" ${S.settings.autoNext ? 'checked' : ''}><span></span></label></div>
    <div class="set"><div>ترجمة عربية تلقائية<small>للفيديوهات لي عنوانها ماهوش بالعربية</small></div><label class="sw"><input type="checkbox" data-set="arDefault" ${S.settings.arDefault ? 'checked' : ''}><span></span></label></div>
    <div class="set"><div>مفتاح التصويت (الرابط الخاص)<small>${need ? (has ? 'مسجل في هذا الجهاز ✓' : li ? 'ما يلزمش، راك داخل' : 'ماهوش مسجل') : 'السيرفر ما يطلبش مفتاح'}</small></div>${need ? (has ? '<button class="btn" data-act="del-key">نحّيه</button>' : '<button class="btn" data-act="set-key">دخّلو</button>') : ''}</div>
    <div class="set"><div>حدّث المحتوى<small>فيديوهات: ${esc(S.meta && S.meta.videosAt ? algiers(S.meta.videosAt) + ' (الجزائر)' : '—')} · أخبار: ${esc(S.meta && S.meta.newsAt ? algiers(S.meta.newsAt) + ' (الجزائر)' : '—')}</small></div><button class="btn" data-act="reload">حدّث</button></div>
    ${S.meta && S.meta.features && S.meta.features.projects ? '<div class="set"><div>🗂 المشاريع والأهداف<small>ملف لكل مشروع: أهداف، تحديات، فرص، مهام، قرارات، مؤشرات</small></div><button class="btn" data-act="projects">افتح</button></div>' : ''}
    <div class="set"><div>📊 التقرير الأسبوعي<small>أرقام آخر 7 أيام من أفعالك، مقارنة بالأسبوع لي فات، واقتراحات</small></div><button class="btn" data-act="report">افتح</button></div>
    <div class="set"><div>💵 التكاليف<small>سقف الصرف والخدمات المستعملة (كلها مجانية دركا)</small></div><button class="btn" data-act="cost">افتح</button></div>
    <div class="set"><div>🧮 المختبر<small>حساب مشروع (التعادل، الاسترداد، السيناريوهات)، مقارنة خيارات، ولوحة تطورك</small></div><button class="btn" data-act="lab">افتح</button></div>
    <div class="set" id="smart-recs"><div>ذكاء التوصيات<small>واش تعلّم التطبيق عليك، الأولويات، الوضعيات، وإعادة الضبط</small></div><button class="btn red" data-act="smart">افتح</button></div>
    <p class="note">الأرقام (مشاهدات، لايكات، تعليقات) من يوتيوب ${S.meta && S.meta.liveComments ? 'مباشرة' : 'عبر RSS، ماشي لحظية'}. التعليقات المباشرة ${S.meta && S.meta.liveComments ? 'خدامة' : 'تحتاج مفتاح YouTube API في السيرفر'}. اضغط مطول على الفيديو = سرعة 2x. السرفر المجاني يرقد بعد 15 دقيقة بلا استعمال، وكي تفتح التطبيق يبان الفيد فورا من الجهاز وهو يفيق في الخلفية.</p>
    ${needKey() ? `<p class="note" role="status">ما راكش داخل: ${+(S.sigDropped || 0)} إشارة (مشاهدة، تفويت، إكمال) ما تسجلتش في هذي الجلسة، والتصويت والحفظ يبقاو في الجهاز برك. ادخل بكلمة السر باش التطبيق يتعلم منك.</p>` : ''}
    <p class="note">ريلزات v38</p>`, 'settings');
}

// ---------- الأخبار ----------
function newsCard(it) {
  const saved = S.saved.some((x) => x.key === it.key);
  return `<article class="ncard" data-key="${esc(it.key)}">
    <div class="nmeta"><span class="dtag">${esc(DOM_AR[it.domain] || '')}</span><span dir="auto">${esc(it.source || '')}</span><span>· ${esc(ago(it.published))}</span>${isNew(it) ? '<span class="newb" style="color:#fff">جديد</span>' : ''}</div>
    <a class="ntitle" dir="auto" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a>
    ${(it.labels || []).map((l) => `<div class="warn">⚠ ${esc(l.text)}</div>`).join('')}
    ${it.why ? `<div class="nwhy">علاش يهمك: ${esc(it.why)}</div>` : ''}
    <div class="nreason">ليش جبتلي هذا؟${reasonTxt(it.reason)} · ${esc(algiers(it.published))} (الجزائر)${it.via ? ' · عبر ' + esc(it.via) : ''}</div>
    <div class="nrow">
      <button class="pill like ${it.myVote === 'like' ? 'on' : ''}" data-act="like" aria-label="عجبني" aria-pressed="${it.myVote === 'like'}">${ICON.like} عجبني</button>
      <button class="pill dislike ${it.myVote === 'dislike' ? 'on' : ''}" data-act="dislike" aria-label="ماعجبنيش" aria-pressed="${it.myVote === 'dislike'}">${ICON.dislike} ماعجبنيش</button>
      <button class="pill save ${saved ? 'on' : ''}" data-act="save" aria-label="حفظ" aria-pressed="${!!saved}">${ICON.save} حفظ</button>
      <button class="pill" data-act="share" aria-label="مشاركة">${ICON.share}</button>
    </div></article>`;
}
function renderNews() {
  const list = filtered('news'); const items = S.items.news; const c = {}; items.forEach((i) => (c[i.domain] = (c[i.domain] || 0) + 1));
  const opts = [['all', 'الكل', items.length], ...S.meta.domains.map(([k, n]) => [k, n, c[k] || 0]).filter((o) => o[2] > 0)];
  $('#news').innerHTML = `<div class="news-h">${opts.map(([k, n, x]) => `<button class="pill ${k === S.domain ? 'on save' : ''}" data-act="domain" data-d="${k}">${esc(n)} ${x}</button>`).join('')}</div>` +
    (list.length ? list.map(newsCard).join('') : '<div class="empty">ما كاين حتى خبر هنا دركا.</div>') +
    `<p class="note">الأخبار من Google News وقائمة مراجعة، آخر 3 أيام، بلا سياسة. الضغط على العنوان يحل المصدر الأصلي.</p>`;
}

// ---------- التبويبات والقائمة ----------
function setTab(tab) {
  if (S.tab === tab) return; S.tab = tab;
  $$('.tab').forEach((b) => { b.classList.toggle('active', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); });
  $('#top').classList.toggle('solid', tab === 'news');
  if (tab === 'news') { watchEnd(); pauseActive(); $('#feed').classList.add('hidden'); $('#news').classList.remove('hidden'); renderNews(); $('#news').scrollTop = 0; updatePlayIcon(false); }
  else { $('#news').classList.add('hidden'); $('#feed').classList.remove('hidden'); if (!S.list.length || S._domainDirty) { S._domainDirty = false; renderFeed(); } else { const i = S.idx; S.idx = -1; setVH(); $('#feed').scrollTop = i * $('#feed').clientHeight; S._resume = true; activate(i).finally(() => (S._resume = false)); } }
  updateBadges();
}
function setDomain(d) {
  S.domain = d; updateBadges();
  if (S.tab === 'videos') { watchEnd(); renderFeed(); } else { renderNews(); S._domainDirty = true; }
}
$('.tabs').addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (b) setTab(b.dataset.tab); });
$('#btn-search').addEventListener('click', openSearch);
$('#btn-bell').addEventListener('click', openNew);
$('#bottom').addEventListener('click', (e) => {
  const b = e.target.closest('.nb'); if (!b) return; const n = b.dataset.nav;
  if (n === 'home') { $$('.nb').forEach((x) => x.classList.toggle('active', x === b)); if (S.tab !== 'videos') setTab('videos'); else if (S.idx > 0) goTo(0, false); }
  if (n === 'domains') openDomains();
  if (n === 'play') { if (S.tab !== 'videos') setTab('videos'); else { enableSound(); togglePlay(); } }
  if (n === 'saved') openSaved();
  if (n === 'settings') openSettings();
});

// ---------- PWA ----------
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded && S.idx <= 0) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
// كل 10 دقايق: نحدّثو الأخبار والفيديوهات الجاية بلا ما نقطعو اللي راك تتفرج فيه
setInterval(async () => { try { const n = await api('/api/feed?tab=news', feedOpt()); if (Array.isArray(n)) { S.items.news = n; if (S.tab === 'news') renderNews(); } await refreshUpcoming(); updateBadges(); } catch {} }, 10 * 60e3);
setVH();
boot();
