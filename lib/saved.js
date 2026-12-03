// المحفوظات متزامنة بين الأجهزة (SPEC F-30): قائمة واحدة للمالك في الـstore، كل حقل يتنظّف، والرابط لازم http(s).
// ما فيها حتى معلومة شخصية: عنوان، رابط، مجال، حساب، ووقت الحفظ.
'use strict';
const MAX = 500;
const PLATFORMS = ['youtube', 'tiktok', 'instagram', 'facebook'];
const CTRL = /[\u0000-\u001f\u007f]/;
const s = (x, max) => (typeof x === 'string' && x.length <= max && !CTRL.test(x) ? x : null);
function clean(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const key = s(x.key, 600); if (!key) return null;
  const out = { key, kind: x.kind === 'news' ? 'news' : 'video' };
  const title = s(x.title, 300); if (title) out.title = title;
  if (x.platform != null) { if (!PLATFORMS.includes(x.platform)) return null; out.platform = x.platform; }
  if (x.id != null) { if (!/^[\w.-]{1,120}$/.test(String(x.id))) return null; out.id = String(x.id); }
  if (x.url != null) { const u = s(x.url, 1000); if (!u || !/^https?:\/\/[^\s<>"']+$/i.test(u)) return null; out.url = u; }
  if (!out.url && !(out.platform && out.id)) return null; // لازم طريقة نوصلو بيها للأصل
  if (typeof x.short === 'boolean') out.short = x.short;
  for (const [k, m] of [['domain', 40], ['channel', 200], ['published', 40]]) { const v = s(x[k], m); if (v) out[k] = v; }
  const t = Date.parse(x.savedAt); out.savedAt = Number.isFinite(t) && t > 1.5e12 && t < Date.now() + 864e5 ? new Date(t).toISOString() : new Date().toISOString();
  return out;
}
const normalize = (v) => ({ items: Array.isArray(v && v.items) ? v.items.map(clean).filter(Boolean).slice(0, MAX) : [] });
function add(st, x) { const it = clean(x); if (!it) return { ok: false, status: 400, error: 'item' }; st.items = [it, ...st.items.filter((y) => y.key !== it.key)].slice(0, MAX); return { ok: true, item: it }; }
function remove(st, key) { if (typeof key !== 'string' || !key) return { ok: false, status: 400, error: 'key' }; const n = st.items.length; st.items = st.items.filter((y) => y.key !== key); return { ok: true, removed: n - st.items.length }; }
// دمج قائمة جهاز مع قائمة السيرفر: اتحاد بالمفتاح، الأحدث حفظا في اللول، والعناصر التالفة تتنحى
function merge(st, list) {
  if (!Array.isArray(list) || list.length > MAX) return { ok: false, status: 400, error: 'list' };
  const m = new Map(st.items.map((y) => [y.key, y])); let added = 0;
  for (const x of list) { const it = clean(x); if (it && !m.has(it.key)) { m.set(it.key, it); added++; } }
  st.items = [...m.values()].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)).slice(0, MAX);
  return { ok: true, added };
}
module.exports = { clean, normalize, add, remove, merge, MAX };
