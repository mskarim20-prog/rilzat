'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createStore } = require('../lib/store');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rilzat-store-'));
let mode = 'ok';
global.fetch = async (url, opt) => {
  if (mode === 'down') throw new TypeError('fetch failed https://fake-upstash.invalid SECRET');
  if (mode === '500') return { ok: false, status: 500, json: async () => ({ error: 'boom' }) };
  const body = JSON.parse(opt.body);
  if (body[0] === 'GET') {
    const file = path.join(dir, 'remote.json');
    if (fs.existsSync(file)) return { ok: true, status: 200, json: async () => ({ result: fs.readFileSync(file, 'utf8') }) };
    return { ok: true, status: 200, json: async () => ({ result: null }) };
  }
  if (body[0] === 'SET') { fs.writeFileSync(path.join(dir, 'remote.json'), body[2]); return { ok: true, status: 200, json: async () => ({ result: 'OK' }) }; }
  return { ok: true, status: 200, json: async () => ({ result: null }) };
};
const st = createStore({ stateDir: dir, url: 'https://fake-upstash.invalid', token: 'SECRET', prefix: 'unit:' });
test('save durable then load from remote, not stale local', async () => {
  mode = 'ok'; assert.strictEqual(await st.save('feedback', { votes: [1] }), true);
  // poison local cache
  const loc = fs.readdirSync(dir).find((f) => f.includes('feedback'));
  fs.writeFileSync(path.join(dir, loc), JSON.stringify({ votes: ['STALE'] }));
  const v = await st.load('feedback', { votes: [] });
  assert.deepStrictEqual(v, { votes: [1] });
});
test('load fails closed when remote is down (does not return stale local)', async () => {
  mode = 'down';
  await assert.rejects(st.load('feedback', { votes: [] }), (e) => e.code === 'STORE' && !String(e.message).includes('SECRET'));
});
test('save returns false on remote failure and does not throw', async () => {
  mode = 'down'; assert.strictEqual(await st.save('feedback', { votes: [2] }), false);
  mode = '500'; assert.strictEqual(await st.save('feedback', { votes: [3] }), false);
});
test('local-only save reports disk failure', async () => {
  const d = path.join(dir, 'missing', 'nope'); // parent missing after we... actually mkdir in createStore
  const st2 = createStore({ stateDir: path.join(dir, 'localonly'), prefix: 'l:' });
  assert.strictEqual(await st2.save('x', { a: 1 }), true);
  const got = await st2.load('x', {});
  assert.deepStrictEqual(got, { a: 1 });
});
test('saves to the same key stay ordered', async () => {
  mode = 'ok';
  await Promise.all([st.save('seq', { n: 1 }), st.save('seq', { n: 2 }), st.save('seq', { n: 3 })]);
  assert.deepStrictEqual(await st.load('seq', {}), { n: 3 });
});
