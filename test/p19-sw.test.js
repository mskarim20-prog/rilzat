'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const sw = fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8');
test('SW install bypasses the HTTP cache so a stale index.html can never be pinned into a new cache version', () => {
  assert.match(sw, /addAll\(SHELL\.map\(\(u\) => new Request\(u, \{ cache: 'reload' \}\)\)\)/);
});
test('SW still skips waiting, claims clients and drops old caches', () => {
  assert.match(sw, /skipWaiting\(\)/); assert.match(sw, /clients\.claim\(\)/); assert.match(sw, /caches\.delete\(k\)/);
});
