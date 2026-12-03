'use strict';
const test = require('node:test'); const assert = require('node:assert');
process.env.APP_PASSWORD = 'test-pass-123'; process.env.SESSION_SECRET = 'x'.repeat(40); process.env.VOTE_KEY = 'vk-test';
const a = require('../lib/auth');
const req = (h) => ({ headers: h });
test('password', () => { assert.ok(a.checkPassword('test-pass-123')); assert.ok(!a.checkPassword('nope')); assert.ok(!a.checkPassword(undefined)); });
test('session cookie valid / tampered', () => { const t = a.makeSession(); assert.strictEqual(a.who(req({ cookie: 'rz_s=' + t })), 'session'); assert.strictEqual(a.who(req({ cookie: 'rz_s=' + t.slice(0, -2) + 'AA' })), ''); });
test('vote key header still works', () => { assert.strictEqual(a.who(req({ 'x-vote-key': 'vk-test' })), 'key'); assert.strictEqual(a.who(req({ 'x-vote-key': 'bad' })), ''); });
test('cookie flags', () => { const c = a.setCookie('t'); for (const f of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(c.includes(f)); });
