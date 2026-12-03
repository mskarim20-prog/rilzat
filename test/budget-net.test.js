'use strict';
// سقف $0 يبقى صارم حتى كي Upstash طايح: نرفضو (fail-closed)
const test = require('node:test'); const assert = require('node:assert');
process.env.UPSTASH_REDIS_REST_URL = 'https://fake-upstash.invalid'; process.env.UPSTASH_REDIS_REST_TOKEN = 't'; process.env.STORE_PREFIX = 'unit:';
global.fetch = async () => { throw new TypeError('fetch failed'); };
const budget = require('../lib/budget');
test('paid call rejected when store unreachable', async () => { await assert.rejects(budget.reserve(0.01), (e) => e.code === 'BUDGET'); });
test('free call still allowed (no spend)', async () => { const r = await budget.reserve(0); assert.ok(r.ok && r.free); });
test('status does not throw when store unreachable', async () => { const s = await budget.status(); assert.strictEqual(s.spentUsd, 0); });
