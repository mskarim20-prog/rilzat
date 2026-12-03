'use strict';
// دورة حياة المجالات وإدارة المصادر (Issue #2 / P1). منطق صافي بلا I/O، قابل للاختبار.
// الشكل المخزّن (مفتاح `domains`): { list:[مجالات مخصصة…], settings:{code:{name?,archived?,sources?:{channelId:'muted'|'removed'}}}, order:[codes] }
// المجالات الأساسية (DOMAINS) ما تتعدّلش في الكود ولا في data/accounts.json: كل تغيير يتسجل في settings فقط وينعكس بالرجوع.

const CODE_RE = /^(?:[a-z]{2,12}|u_[a-z0-9]+)$/;
const CH_RE = /^[A-Za-z0-9_-]{3,64}$/;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const fail = (error, status = 400) => ({ ok: false, error, status });
const OK = { ok: true };

const validCode = (c) => typeof c === 'string' && CODE_RE.test(c);
const validChannelId = (c) => typeof c === 'string' && CH_RE.test(c);

function cleanKeywords(kw) {
  if (kw == null) return [];
  if (!Array.isArray(kw) || kw.length > 5) return null;
  const out = [];
  for (const x of kw) {
    if (typeof x !== 'string') return null;
    const t = x.trim().slice(0, 40);
    if (/[\u0000-\u001f\u007f<>]/.test(t)) return null;
    if (t) out.push(t);
  }
  return out;
}

function cleanName(n) {
  if (typeof n !== 'string') return null;
  const t = n.replace(/\s+/g, ' ').trim();
  if (t.length < 2 || t.length > 80) return null;
  if (/[\u0000-\u001f\u007f<>]/.test(t)) return null;
  return t;
}

// توافق مع الشكل القديم { list:[] }
function normalize(st) {
  const s = st && typeof st === 'object' && !Array.isArray(st) ? st : {};
  const settings = s.settings && typeof s.settings === 'object' && !Array.isArray(s.settings) ? s.settings : {};
  return { ...s, list: Array.isArray(s.list) ? s.list : [], settings, order: Array.isArray(s.order) ? s.order.filter((c) => typeof c === 'string') : [] };
}

const settingsOf = (st, code) => (own(st.settings, code) && st.settings[code] && typeof st.settings[code] === 'object' ? st.settings[code] : {});
const ensureSettings = (st, code) => { if (!own(st.settings, code) || !st.settings[code] || typeof st.settings[code] !== 'object') st.settings[code] = {}; return st.settings[code]; };
const isCore = (core, code) => core.some(([c]) => c === code);
const listEntry = (st, code) => st.list.find((d) => d.code === code);
const isKnown = (core, st, code) => validCode(code) && (isCore(core, code) || !!listEntry(st, code));

// كل المجالات بالترتيب النهائي: [{code,name,core,archived,paused,hasEntry}]
function all(core, st) {
  const base = core.map(([code, name]) => ({ code, name, core: true }));
  for (const d of st.list) if (d && d.code && !isCore(core, d.code)) base.push({ code: d.code, name: d.name, core: false });
  base.forEach((x, i) => {
    const s = settingsOf(st, x.code); const e = listEntry(st, x.code);
    if (x.core && typeof s.name === 'string' && s.name) x.name = s.name;
    x.archived = !!s.archived; x.paused = !!(e && e.paused); x.hasEntry = !!e; x._i = i;
  });
  const idx = new Map(st.order.map((c, i) => [c, i]));
  base.sort((a, b) => (idx.has(a.code) ? idx.get(a.code) : 1e6 + a._i) - (idx.has(b.code) ? idx.get(b.code) : 1e6 + b._i));
  return base.map(({ _i, ...x }) => x);
}

// edit: core → name فقط (name:null يرجّع الاسم الأصلي)؛ custom → name و/أو keywords
function edit(core, st, code, patch) {
  if (!isKnown(core, st, code)) return fail('domain', 404);
  const p = patch && typeof patch === 'object' ? patch : {};
  const hasName = own(p, 'name'); const hasKw = own(p, 'keywords');
  if (!hasName && !hasKw) return fail('nothing');
  const e = listEntry(st, code); const c = isCore(core, code);
  if (hasKw && (c || !e)) return fail('keywords-core');
  let name; let kw;
  if (hasName) {
    if (p.name === null && c) name = null;
    else { name = cleanName(p.name); if (name == null) return fail('name'); }
  }
  if (hasKw) { kw = cleanKeywords(p.keywords); if (kw == null) return fail('keywords'); }
  if (hasName) {
    if (c) { const s = ensureSettings(st, code); if (name == null) delete s.name; else s.name = name; }
    else e.name = name;
  }
  if (hasKw) e.keywords = kw;
  return OK;
}

function reorder(core, st, codes) {
  if (!Array.isArray(codes) || codes.length < 1 || codes.length > 100) return fail('order');
  const seen = new Set();
  for (const c of codes) { if (!isKnown(core, st, c) || seen.has(c)) return fail('order'); seen.add(c); }
  const rest = all(core, st).map((x) => x.code).filter((c) => !seen.has(c));
  st.order = [...codes, ...rest];
  return OK;
}

function setArchived(core, st, code, flag) {
  if (!isKnown(core, st, code)) return fail('domain', 404);
  const s = ensureSettings(st, code);
  if (flag) s.archived = true; else delete s.archived;
  return OK;
}

// المصادر: كتالوج (accounts.json) تظهر في المجال الأساسي تاعها (baseOf)، والمكتشفة من entry.channels
function sources(core, st, code, accounts, baseOf) {
  if (!isKnown(core, st, code)) return null;
  const seen = new Set(); const out = [];
  const state = settingsOf(st, code).sources || {};
  const push = (channelId, name, origin) => {
    if (!channelId || seen.has(channelId) || !validChannelId(channelId)) return; seen.add(channelId);
    out.push({ channelId, name: String(name || channelId), origin, status: own(state, channelId) && (state[channelId] === 'muted' || state[channelId] === 'removed') ? state[channelId] : 'active', trust: trustOf(st, code, channelId) });
  };
  for (const a of accounts || []) if (a.platform === 'youtube' && a.channelId && baseOf(a.channelId) === code) push(a.channelId, a.name, 'catalog');
  const e = listEntry(st, code);
  for (const c of (e && e.channels) || []) if (c) push(c.channelId, c.name, 'discovered');
  return out;
}

const TRANSITIONS = {
  mute: { from: ['active', 'muted'], to: 'muted' },
  unmute: { from: ['active', 'muted'], to: 'active' },
  remove: { from: ['active', 'muted', 'removed'], to: 'removed' },
  restore: { from: ['active', 'removed'], to: 'active' },
};
function setSource(core, st, code, channelId, action, accounts, baseOf) {
  const t = own(TRANSITIONS, action) ? TRANSITIONS[action] : null;
  if (!t) return fail('action');
  if (!isKnown(core, st, code)) return fail('domain', 404);
  if (!validChannelId(channelId)) return fail('channel');
  const list = sources(core, st, code, accounts, baseOf);
  const src = list.find((x) => x.channelId === channelId);
  if (!src) return fail('source', 404);
  if (!t.from.includes(src.status)) return fail('state', 409);
  const s = ensureSettings(st, code); s.sources = s.sources && typeof s.sources === 'object' && !Array.isArray(s.sources) ? s.sources : {};
  if (t.to === 'active') delete s.sources[channelId]; else s.sources[channelId] = t.to;
  if (!Object.keys(s.sources).length) delete s.sources;
  return OK;
}

// درجة الثقة في المصدر (المالك يحددها): high | normal | low — تأثر على «المصداقية» في الترتيب (جلسة المالك فقط)
const TRUST = ['high', 'normal', 'low'];
function trustOf(st, code, channelId) {
  const m = settingsOf(st, code).trust;
  return m && own(m, channelId) && (m[channelId] === 'high' || m[channelId] === 'low') ? m[channelId] : 'normal';
}
function setTrust(core, st, code, channelId, grade, accounts, baseOf) {
  if (!TRUST.includes(grade)) return fail('trust');
  if (!isKnown(core, st, code)) return fail('domain', 404);
  if (!validChannelId(channelId)) return fail('channel');
  const list = sources(core, st, code, accounts, baseOf);
  if (!list.find((x) => x.channelId === channelId)) return fail('source', 404);
  const s = ensureSettings(st, code); s.trust = s.trust && typeof s.trust === 'object' && !Array.isArray(s.trust) ? s.trust : {};
  if (grade === 'normal') delete s.trust[channelId]; else s.trust[channelId] = grade;
  if (!Object.keys(s.trust).length) delete s.trust;
  return OK;
}
// خريطة channelId → درجة لكل المجالات (للترتيب)
function trustMap(st) {
  const out = {};
  for (const s of Object.values(st.settings || {})) {
    const m = s && s.trust; if (!m || typeof m !== 'object') continue;
    for (const [ch, g] of Object.entries(m)) if (g === 'high' || g === 'low') out[ch] = g;
  }
  return out;
}
// الخمول: آخر فيديو منشور (من RSS، مهما كان قديم). بلا معلومة ⇒ unknown، ما نقولوش «خامل» بلا دليل
const DORMANT_DAYS = 60;
function dormancy(lastISO, now = Date.now(), days = DORMANT_DAYS) {
  const t = Date.parse(lastISO || '');
  if (!Number.isFinite(t)) return { state: 'unknown', lastPublished: null, days: null };
  const d = Math.max(0, Math.floor((now - t) / 864e5));
  return { state: d > days ? 'dormant' : 'active', lastPublished: new Date(t).toISOString(), days: d };
}

function sourceStatus(st, code, channelId) {
  const m = settingsOf(st, code).sources;
  return m && own(m, channelId) && (m[channelId] === 'muted' || m[channelId] === 'removed') ? m[channelId] : 'active';
}

// عنصر فيديو/خبر: مخفي إذا مجاله مؤرشف أو مصدره مكتوم/محذوف في مجاله
function isHidden(st, item) {
  const code = item && item.domain; if (!code) return false;
  if (settingsOf(st, code).archived) return true;
  const ch = item.channelId || item.account;
  return !!ch && sourceStatus(st, code, ch) !== 'active';
}

function prune(st, code) {
  if (own(st.settings, code)) delete st.settings[code];
  st.order = st.order.filter((c) => c !== code);
}

module.exports = { TRUST, DORMANT_DAYS, trustOf, setTrust, trustMap, dormancy, CODE_RE, validCode, validChannelId, cleanKeywords, cleanName, normalize, all, edit, reorder, setArchived, sources, setSource, sourceStatus, isHidden, prune, isKnown };
