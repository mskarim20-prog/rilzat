// حدود: معدّل الطلبات لكل IP، حجم الجسم، ورؤوس الأمان.
'use strict';
const buckets = new Map();
const ip = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
// limit(req, 'login', 5, 15*60e3) -> true إذا مسموح
function limit(req, name, max, windowMs) {
  const key = name + '|' + ip(req); const now = Date.now();
  let b = buckets.get(key); if (!b || now - b.t > windowMs) { b = { t: now, n: 0 }; buckets.set(key, b); }
  b.n++; if (buckets.size > 5000) for (const [k2, v] of buckets) if (now - v.t > 36e5) buckets.delete(k2);
  return b.n <= max;
}
class TooLarge extends Error { constructor() { super('too large'); this.code = 413; } }
async function readBody(req, max) {
  const len = +req.headers['content-length'] || 0; if (len > max) throw new TooLarge();
  let body = ''; for await (const c of req) { body += c; if (body.length > max) throw new TooLarge(); }
  return body;
}
async function readJSON(req, max) { const s = await readBody(req, max); try { const j = JSON.parse(s || '{}'); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; } }
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com https://s.ytimg.com",
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://www.tiktok.com https://www.instagram.com https://www.facebook.com",
  "img-src 'self' data: blob: https://i.ytimg.com https://*.ytimg.com https://*.ggpht.com https://*.googleusercontent.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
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
function sameOrigin(req) { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } }
module.exports = { limit, readBody, readJSON, headers, sameOrigin, TooLarge, ip };
