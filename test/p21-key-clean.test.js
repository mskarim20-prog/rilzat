'use strict';
// Owner's phone: "السيرفر فاق بصح ما جاش الفيد" forever. A private link pasted from a chat app carried an invisible
// RTL/zero-width char into the stored vote key; fetch() throws TypeError on such a header, every feed try failed.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
function ctx(stored) {
  const m = new Map(stored == null ? [] : [['voteKey', stored]]);
  const c = { localStorage: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }, String };
  vm.createContext(c);
  for (const re of [/const cleanKey = [^\n]*/, /const storedKey = [^\n]*/, /function why\(e\) \{[\s\S]*?\n\}/]) { const x = app.match(re); assert.ok(x, String(re)); vm.runInContext(x[0].replace(/^const /, 'var '), c); }
  return { c, m };
}
// a header value the browser accepts: printable ASCII only
const headerSafe = (v) => /^[\x21-\x7E]*$/.test(v);
test('invisible / non-Latin chars are stripped from the key (RLM, LRM, ZWSP, NBSP, Arabic, spaces, newline)', () => {
  const { c } = ctx();
  for (const bad of ['\u200fAbC-12_x', 'AbC-12_x\u200e', 'Ab\u200bC-12_x', 'AbC-12_x\u00a0', 'AbC-12_xا', ' AbC-12_x\n']) {
    const k = c.cleanKey(bad); assert.equal(k, 'AbC-12_x', JSON.stringify(bad)); assert.ok(headerSafe(k));
  }
  assert.equal(c.cleanKey(null), ''); assert.equal(c.cleanKey(undefined), '');
});
test('a bad key already stored on the phone is healed on read (and written back); all-invisible key is removed', () => {
  const a = ctx('PQ-0abc\u200f'); assert.equal(a.c.storedKey(), 'PQ-0abc'); assert.equal(a.m.get('voteKey'), 'PQ-0abc');
  const b = ctx('\u200f\u200b'); assert.equal(b.c.storedKey(), ''); assert.equal(b.m.has('voteKey'), false);
  const d = ctx('PQ-0abc'); assert.equal(d.c.storedKey(), 'PQ-0abc');
});
test('every way the key enters is cleaned (?k=, prompts)', () => {
  assert.ok(app.includes("const k = cleanKey(u.searchParams.get('k'))"));
  assert.ok(app.includes("const x = cleanKey(prompt(") && app.includes("case 'set-key': { const k = cleanKey(prompt("));
  assert.ok(!/localStorage\.setItem\('voteKey', (?!k\)|x\)|k\);)/.test(app), 'no raw key writes');
});
test('feed retry drops an unusable key instead of failing all tries', () => {
  assert.ok(/last\.name === 'TypeError' && \/header\/i\.test\(String\(last\.message\)\) && storedKey\(\)\) \{ try \{ localStorage\.removeItem\('voteKey'\)/.test(app));
});
test('error screens name the reason and the app version', () => {
  const { c } = ctx();
  assert.equal(c.why({ status: 503 }), 'HTTP 503'); assert.ok(c.why({ name: 'AbortError' }).includes('انتهى الوقت'));
  assert.ok(c.why(new TypeError("Failed to read the 'headers' property")).startsWith('TypeError: Failed'));
  assert.ok(app.includes("tm.textContent = why(first.e) + ' · ' + APP_V;") && app.includes("tm.textContent = why(e) + ' · ' + APP_V;"));
  assert.match(app, /const APP_V = 'v\d+';/); const v = app.match(/const APP_V = 'v(\d+)'/)[1];
  assert.ok(app.includes('ريلزات v' + v), 'APP_V matches the settings label');
});
