'use strict';
// Upstash مزيّف: نختبرو أخطاء الشبكة بلا ما نلمسو أي سيرفر حقيقي
const test = require('node:test'); const assert = require('node:assert');
process.env.UPSTASH_REDIS_REST_URL = 'https://fake-upstash.invalid'; process.env.UPSTASH_REDIS_REST_TOKEN = 'SECRET-TOKEN-xyz'; process.env.STORE_PREFIX = 'unit:';
let mode = 'ok';
global.fetch = async (url, opt) => {
  if (mode === 'down') throw new TypeError('fetch failed https://fake-upstash.invalid SECRET-TOKEN-xyz');
  if (mode === 'timeout') { const e = new Error('aborted'); e.name = 'TimeoutError'; throw e; }
  if (mode === '500') return { ok: false, status: 500, json: async () => ({ error: 'boom' }) };
  if (mode === 'badjson') return { ok: true, status: 200, json: async () => { throw new Error('x'); } };
  const body = JSON.parse(opt.body);
  if (url.endsWith('/pipeline')) return { ok: true, status: 200, json: async () => body.map((c) => (c[0] === 'BAD' ? { error: 'ERR bad' } : { result: c[1] })) };
  return { ok: true, status: 200, json: async () => ({ result: body[1] }) };
};
const kv = require('../lib/kv');
const noLeak = (e) => { const m = String(e && e.message); assert.ok(!m.includes('SECRET-TOKEN') && !m.includes('fake-upstash'), 'leak: ' + m); };
test('enabled + prefix', () => { assert.ok(kv.enabled); assert.strictEqual(kv.k('feedback'), 'unit:feedback'); });
test('cmd ok', async () => { mode = 'ok'; assert.strictEqual(await kv.cmd(['GET', 'unit:a']), 'unit:a'); });
test('cmd network down -> clean error, no URL/token', async () => { mode = 'down'; await assert.rejects(kv.cmd(['GET', 'x']), (e) => { noLeak(e); assert.ok(e.network); return /network error/.test(e.message); }); });
test('cmd timeout', async () => { mode = 'timeout'; await assert.rejects(kv.cmd(['GET', 'x']), /network timeout/); });
test('cmd http 500', async () => { mode = '500'; await assert.rejects(kv.cmd(['GET', 'x']), /upstash 500/); });
test('cmd bad json -> no result, no crash', async () => { mode = 'badjson'; assert.strictEqual(await kv.cmd(['GET', 'x']), undefined); });
test('pipeline ok + per-item error', async () => {
  mode = 'ok'; assert.deepStrictEqual(await kv.pipeline([['GET', 'a'], ['GET', 'b']]), ['a', 'b']);
  await assert.rejects(kv.pipeline([['GET', 'a'], ['BAD', 'b']]), /ERR bad/);
  mode = 'down'; await assert.rejects(kv.pipeline([['GET', 'a']]), (e) => { noLeak(e); return true; });
  mode = 'badjson'; await assert.rejects(kv.pipeline([['GET', 'a']]), /pipeline/);
});
test('write never throws on network failure, counts it, keeps order', async () => {
  const origErr = console.error; const logged = []; console.error = (...a) => logged.push(a.join(' '));
  try {
    mode = 'down'; const f0 = kv.stats.fail;
    assert.strictEqual(await kv.write(['SET', 'x', '1']), null); assert.strictEqual(kv.stats.fail, f0 + 1);
    mode = 'ok'; const order = []; await Promise.all([kv.write(['SET', 'a', '1']).then(() => order.push(1)), kv.write(['SET', 'b', '2']).then(() => order.push(2))]);
    assert.deepStrictEqual(order, [1, 2]); await kv.flush();
    assert.ok(logged.every((l) => !l.includes('SECRET-TOKEN') && !l.includes('fake-upstash')));
  } finally { console.error = origErr; }
});
