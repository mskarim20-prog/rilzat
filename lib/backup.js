// تحقق صارم من نسخة احتياطية قبل الاسترجاع (مراجعة #12): أي سجل تالف ⇒ نرفضو النسخة كاملة، والحقول المجهولة تتنحّى
'use strict';
const VOTES = ['like', 'dislike'];
const SIGS = ['watch', 'skip', 'complete', 'rewatch', 'save', 'share', 'idea', 'more', 'applicable', 'less'];
const PLATFORMS = ['youtube', 'tiktok', 'instagram', 'facebook'];
const MAX_VOTES = 5000, MAX_SIGNALS = 3000, MAX_LIST = 500;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x, max = 600) => typeof x === 'string' && x.length <= max;
const ts = (x) => typeof x === 'number' && Number.isFinite(x) && x > 1.5e12 && x < 4.1e12; // 2017..2099
const optStr = (o, out, k, max) => { if (o[k] == null) return true; if (!str(o[k], max)) return false; out[k] = o[k]; return true; };
function common(o, out) {
  for (const [k, max] of [['domain', 40], ['channel', 200], ['channelName', 300], ['title', 600], ['kind', 20], ['reason', 30]]) if (!optStr(o, out, k, max)) return false;
  if (o.short != null) { if (typeof o.short !== 'boolean') return false; out.short = o.short; }
  if (o.tokens != null) { if (!Array.isArray(o.tokens) || o.tokens.length > 60 || !o.tokens.every((t) => str(t, 60))) return false; out.tokens = o.tokens.slice(); }
  return true;
}
function vote(v) {
  if (!isObj(v) || !str(v.key) || !v.key || !VOTES.includes(v.vote) || !ts(v.ts)) return null;
  const out = { key: v.key, vote: v.vote, ts: v.ts }; if (!common(v, out)) return null;
  if (v.partial != null) { if (v.partial !== true) return null; out.partial = true; }
  if (v.depth != null) { if (typeof v.depth !== 'number' || !(v.depth >= 0 && v.depth <= 1)) return null; out.depth = v.depth; }
  return out;
}
function signal(s) {
  if (!isObj(s) || !str(s.key) || !s.key || !SIGS.includes(s.type) || !ts(s.ts)) return null;
  const out = { key: s.key, type: s.type, ts: s.ts }; if (!common(s, out)) return null;
  if (s.ms != null) { if (typeof s.ms !== 'number' || !(s.ms >= 0 && s.ms <= 36e5)) return null; out.ms = s.ms; }
  if (s.pct != null) { if (typeof s.pct !== 'number' || !(s.pct >= 0 && s.pct <= 1)) return null; out.pct = s.pct; }
  return out;
}
const strList = (a, max = 300) => Array.isArray(a) && a.length <= MAX_LIST && a.every((x) => str(x, max));
const numMap = (o, lo, hi) => isObj(o) && Object.keys(o).length <= 100 && Object.entries(o).every(([k, n]) => str(k, 60) && typeof n === 'number' && n >= lo && n <= hi);
function prefsOf(p, modes, codeOk) {
  if (!isObj(p)) return null;
  const out = { priority: {}, mode: 'none', blocked: [], excludedTopics: [] };
  if (p.priority != null) { if (!numMap(p.priority, -2, 2) || !Object.keys(p.priority).every(codeOk)) return null; out.priority = { ...p.priority }; }
  if (p.mode != null) { if (!str(p.mode, 30) || !modes[p.mode]) return null; out.mode = p.mode; }
  if (p.blocked != null) { if (!strList(p.blocked, 200)) return null; out.blocked = p.blocked.slice(); }
  if (p.excludedTopics != null) { if (!strList(p.excludedTopics, 100)) return null; out.excludedTopics = p.excludedTopics.slice(); }
  if (p.blockedNames != null) { if (!isObj(p.blockedNames) || Object.keys(p.blockedNames).length > MAX_LIST || !Object.entries(p.blockedNames).every(([k, v]) => str(k, 200) && str(v, 300))) return null; out.blockedNames = { ...p.blockedNames }; }
  if (p.weights != null) { if (!numMap(p.weights, 0, 1)) return null; out.weights = { ...p.weights }; }
  if (p.mix != null) { if (!numMap(p.mix, 0, 1) || !Object.keys(p.mix).every((k) => ['matched', 'related', 'discovery', 'test'].includes(k))) return null; out.mix = { ...p.mix }; }
  if (p.platformsOff != null) { if (!Array.isArray(p.platformsOff) || !p.platformsOff.every((x) => PLATFORMS.includes(x))) return null; out.platformsOff = [...new Set(p.platformsOff)]; }
  return out;
}
// يرجّع { ok:true, feedback, signals, prefs } ولا { ok:false, error } — ما يبدّل والو في المدخل
function validate(data, { modes = {}, codeOk = () => true } = {}) {
  if (!isObj(data) || !isObj(data.feedback) || !isObj(data.signals)) return { ok: false, error: 'shape' };
  const V = data.feedback.votes, S = data.signals.items;
  if (!Array.isArray(V) || V.length > MAX_VOTES) return { ok: false, error: 'votes' };
  if (!Array.isArray(S) || S.length > MAX_SIGNALS) return { ok: false, error: 'signals' };
  const votes = V.map(vote); if (votes.some((x) => !x)) return { ok: false, error: 'vote-record' };
  const items = S.map(signal); if (items.some((x) => !x)) return { ok: false, error: 'signal-record' };
  const prefs = prefsOf(data.prefs, modes, codeOk); if (!prefs) return { ok: false, error: 'prefs' };
  return { ok: true, feedback: { votes }, signals: { items }, prefs };
}
module.exports = { validate, MAX_VOTES, MAX_SIGNALS };
