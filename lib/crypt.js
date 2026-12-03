// تشفير عند التخزين (AES-256-GCM) للمعلومات الحساسة المستقبلية (أهداف، مشاريع).
// المفتاح: DATA_KEY = 32 بايت base64 (ولا hex 64). الصيغة: v1.<iv>.<tag>.<ciphertext> (base64url)
'use strict';
const crypto = require('crypto');
function keyFrom(raw = process.env.DATA_KEY || '') {
  let b = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (b.length !== 32) throw new Error('DATA_KEY must be 32 bytes (base64 or hex)');
  return b;
}
function encrypt(obj, key = keyFrom(), aad = 'rilzat') {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(Buffer.from(JSON.stringify(obj), 'utf8')), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}
function decrypt(s, key = keyFrom(), aad = 'rilzat') {
  const [v, iv, tag, ct] = String(s).split('.');
  if (v !== 'v1' || !iv || !tag || ct == null) throw new Error('bad ciphertext');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url')); d.setAAD(Buffer.from(aad)); d.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8'));
}
const available = () => { try { keyFrom(); return true; } catch { return false; } };
module.exports = { encrypt, decrypt, keyFrom, available };
