'use strict';
const test = require('node:test'); const assert = require('node:assert'); const { Readable } = require('stream');
const g = require('../lib/guard');
const mkReq = (headers = {}, chunks = [], addr = '10.0.0.1') => Object.assign(Readable.from(chunks.map((c) => Buffer.from(c))), { headers, socket: { remoteAddress: addr } });
test('rate limit per ip + name, window reset', () => {
  const a = mkReq({ 'x-forwarded-for': '9.9.9.9' }); const b = mkReq({ 'x-forwarded-for': '2.2.2.2' });
  for (let i = 0; i < 3; i++) assert.ok(g.limit(a, 't1', 3, 60e3)); assert.ok(!g.limit(a, 't1', 3, 60e3));
  assert.ok(g.limit(b, 't1', 3, 60e3), 'other ip not affected'); assert.ok(g.limit(a, 't2', 3, 60e3), 'other bucket not affected');
  assert.ok(g.limit(a, 't3', 1, 1)); return new Promise((r) => setTimeout(() => { assert.ok(g.limit(a, 't3', 1, 1), 'window resets'); r(); }, 5));
});
test('ip uses last X-Forwarded-For hop (proxy-appended), not the spoofable first', () => {
  assert.strictEqual(g.ip(mkReq({ 'x-forwarded-for': '9.9.9.9, 1.2.3.4' })), '1.2.3.4');
  assert.strictEqual(g.ip(mkReq({ 'x-forwarded-for': '1.2.3.4' })), '1.2.3.4');
});
test('ip fallback to socket', () => { assert.strictEqual(g.ip(mkReq({}, [], '7.7.7.7')), '7.7.7.7'); });
test('readJSON: object ok, invalid/array -> null', async () => {
  assert.deepStrictEqual(await g.readJSON(mkReq({}, ['{"a":', '1}']), 100), { a: 1 });
  assert.strictEqual(await g.readJSON(mkReq({}, ['not json']), 100), null);
  assert.strictEqual(await g.readJSON(mkReq({}, ['[1,2]']), 100), null);
  assert.deepStrictEqual(await g.readJSON(mkReq({}, []), 100), {});
});
test('readJSON: too large -> 413 (header and streamed)', async () => {
  await assert.rejects(g.readJSON(mkReq({ 'content-length': '5000' }, ['{}']), 100), (e) => e.code === 413);
  await assert.rejects(g.readJSON(mkReq({}, ['{"a":"' + 'x'.repeat(200) + '"}']), 100), (e) => e.code === 413);
});
test('security headers + CSP', () => {
  const h = g.headers(mkReq({ 'x-forwarded-proto': 'https' }));
  assert.match(h['content-security-policy'], /default-src 'self'/); assert.match(h['content-security-policy'], /frame-ancestors 'none'/); assert.match(h['content-security-policy'], /object-src 'none'/);
  assert.strictEqual(h['x-frame-options'], 'DENY'); assert.strictEqual(h['x-content-type-options'], 'nosniff'); assert.ok(h['strict-transport-security']);
  assert.ok(!g.headers(mkReq({}))['strict-transport-security'], 'no HSTS on plain http');
});
test('sameOrigin checks host and protocol of the full Origin', () => {
  assert.ok(g.sameOrigin(mkReq({ host: 'rilzat.onrender.com' })));
  assert.ok(g.sameOrigin(mkReq({ host: 'rilzat.onrender.com', 'x-forwarded-proto': 'https', origin: 'https://rilzat.onrender.com' })));
  assert.ok(!g.sameOrigin(mkReq({ host: 'rilzat.onrender.com', 'x-forwarded-proto': 'https', origin: 'http://rilzat.onrender.com' })), 'http origin on https');
  assert.ok(!g.sameOrigin(mkReq({ host: 'rilzat.onrender.com', origin: 'https://evil.example' })));
  assert.ok(!g.sameOrigin(mkReq({ host: 'rilzat.onrender.com', origin: 'https://rilzat.onrender.com.evil.example' })));
  assert.ok(!g.sameOrigin(mkReq({ host: 'rilzat.onrender.com', origin: 'garbage' })));
});
test('readJSON counts UTF-8 bytes, not JS string length', async () => {
  const chunk = Buffer.from('{"a":"éééééééééé"}', 'utf8'); // é is 2 bytes
  assert.ok(chunk.length > 16);
  await assert.rejects(g.readJSON(mkReq({}, [chunk]), 16), (e) => e.code === 413);
});
