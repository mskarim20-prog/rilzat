'use strict';
const test = require('node:test'); const assert = require('node:assert');
delete process.env.UPSTASH_REDIS_REST_URL; // اختبار بلا Redis (العدّاد المحلي)
const b = require('../lib/budget');
test('cap $0: free call ok, paid call rejected', async () => { assert.ok((await b.reserve(0)).ok); await assert.rejects(b.reserve(0.001), (e) => e.code === 'BUDGET'); });
test('status says free only', async () => { const s = await b.status(); assert.strictEqual(s.capUsd, 0); assert.strictEqual(s.freeOnly, true); });
