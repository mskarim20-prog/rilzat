// الدخول: كلمة سر (APP_PASSWORD) -> كوكي جلسة موقّعة HMAC (SESSION_SECRET)، HttpOnly Secure SameSite=Strict.
// الرابط القديم ?k= / x-vote-key (VOTE_KEY) يبقى يخدم.
'use strict';
const crypto = require('crypto');
const PASS = process.env.APP_PASSWORD || '';
const SECRET = process.env.SESSION_SECRET || '';
const VOTE_KEY = process.env.VOTE_KEY || '';
const COOKIE = 'rz_s';
const MAX_AGE = 30 * 864e2; // 30 يوم
const eq = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
const sign = (p) => crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
function makeSession() {
  const p = Buffer.from(JSON.stringify({ v: 1, exp: Math.floor(Date.now() / 1000) + MAX_AGE, n: crypto.randomBytes(6).toString('base64url') })).toString('base64url');
  return p + '.' + sign(p);
}
function checkSession(tok) {
  if (!SECRET || !tok || tok.length > 400) return false;
  const [p, s] = tok.split('.'); if (!p || !s || !eq(s, sign(p))) return false;
  try { const j = JSON.parse(Buffer.from(p, 'base64url').toString()); return j.exp > Date.now() / 1000; } catch { return false; }
}
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((x) => x[0]).map(([a, ...b]) => [a, decodeURIComponent(b.join('='))]));
// يرجع 'session' | 'key' | '' (حتى حاجة)
function who(req, u) {
  if (checkSession(cookies(req)[COOKIE])) return 'session';
  if (VOTE_KEY) { const k = req.headers['x-vote-key'] || (u && u.searchParams.get('k')); if (k && eq(k, VOTE_KEY)) return 'key'; }
  return '';
}
const needed = () => !!(VOTE_KEY || PASS);
const loginEnabled = () => !!(PASS && SECRET);
// vote: الجلسة أو المفتاح القديم. settings: الجلسة برك (ولو ما كاش دخول مضبوط، نرفضو — fail-closed).
function allow(me, scope) {
  if (scope === 'vote') return me === 'session' || me === 'key';
  if (scope === 'settings') return me === 'session';
  return false;
}

const checkPassword = (p) => loginEnabled() && typeof p === 'string' && p.length <= 200 && eq(p, PASS);
const setCookie = (tok) => `${COOKIE}=${tok}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`;
const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
module.exports = { who, needed, loginEnabled, checkPassword, makeSession, checkSession, setCookie, clearCookie, allow };
