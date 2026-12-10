// حدود: معدّل الطلبات لكل IP، حجم الجسم، ورؤوس الأمان.
'use strict';
const buckets = new Map();
const MAX_BUCKETS = 2000;
// ورا بروكسي يضيف الـIP في آخر X-Forwarded-For (مثل Render)، ناخذو آخر خانة. TRUST_PROXY_HOPS=0 يرجع لأول (من غير بروكسي).
const PROXY_HOPS = Math.max(0, Number(process.env.TRUST_PROXY_HOPS ?? 1));
function ip(req) {
  const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length) return parts[PROXY_HOPS > 0 ? parts.length - 1 : 0] || '?';
  return req.socket.remoteAddress || '?';
}
// limit(req, 'login', 5, 15*60e3) -> true إذا مسموح
function limit(req, name, max, windowMs) {
  const key = name + '|' + ip(req); const now = Date.now();
  let b = buckets.get(key); if (!b || now - b.t > windowMs) { b = { t: now, n: 0 }; buckets.set(key, b); }
  b.n++;
  if (buckets.size > MAX_BUCKETS) {
    for (const [k2, v] of buckets) if (now - v.t > windowMs || now - v.t > 36e5) buckets.delete(k2);
    if (buckets.size > MAX_BUCKETS) { const oldest = [...buckets.entries()].sort((a, b) => a[1].t - b[1].t).slice(0, buckets.size - MAX_BUCKETS); for (const [k2] of oldest) buckets.delete(k2); }
  }
  return b.n <= max;
}
class TooLarge extends Error { constructor() { super('too large'); this.code = 413; } }
async function readBody(req, max) {
  const len = +req.headers['content-length'] || 0; if (len > max) throw new TooLarge();
  const chunks = []; let n = 0;
  for await (const c of req) { const buf = Buffer.isBuffer(c) ? c : Buffer.from(c); n += buf.length; if (n > max) throw new TooLarge(); chunks.push(buf); }
  return Buffer.concat(chunks).toString('utf8');
}
async function readJSON(req, max) { const s = await readBody(req, max); try { const j = JSON.parse(s || '{}'); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; } }
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com https://s.ytimg.com",
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://www.tiktok.com https://www.instagram.com https://www.facebook.com",
  "img-src 'self' data: blob: https://i.ytimg.com https://*.ytimg.com https://*.ggpht.com https://*.googleusercontent.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://i.ytimg.com https://fonts.googleapis.com https://fonts.gstatic.com",
  "media-src 'self' blob:",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "manifest-src 'self'", "worker-src 'self'",
].join('; ');
function headers(req) {
  const h = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()', 'cross-origin-opener-policy': 'same-origin-allow-popups', 'content-security-policy': CSP };
  if (req.headers['x-forwarded-proto'] === 'https') h['strict-transport-security'] = 'max-age=15552000';
  return h;
}
// طلبات الكتابة لازم تجي من نفس الموقع (حماية زايدة فوق SameSite)
function sameOrigin(req) {
  const o = req.headers.origin; if (!o) return true;
  try {
    const u = new URL(o);
    if (u.host !== req.headers.host) return false;
    const proto = req.headers['x-forwarded-proto'] || (req.socket && req.socket.encrypted ? 'https' : 'http');
    if (proto && u.protocol !== proto + ':') return false;
    return true;
  } catch { return false; }
}
module.exports = { limit, readBody, readJSON, headers, sameOrigin, TooLarge, ip, MAX_BUCKETS };
