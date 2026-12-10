'use strict';
// Snapshot-first boot: logic of saveSnap/loadSnap (extracted from public/app.js) + wiring that clears it on key removal/logout.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const a = app.indexOf("const SNAP_KEY"), b = app.indexOf('async function fetchMeta');
assert.ok(a > 0 && b > a, 'snapshot block not found');
function sandbox(key = '') {
  const store = new Map();
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const ctx = { isSeen: () => false, localStorage, S: { meta: { authed: false, domains: [['x', 'X']] }, items: { videos: [{ key: 'v1' }], news: [] } }, storedKey: () => key, JSON, Date, Array };
  ctx.LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } } };
  vm.createContext(ctx); vm.runInContext(app.slice(a, b) + '\nthis.api={saveSnap,loadSnap,clearSnap,snapMode,SNAP_MAX_AGE};', ctx);
  return { ctx, store, api: ctx.api };
}
test('save then load round-trips; mode follows session/key/anon', () => {
  const s = sandbox('K'); s.api.saveSnap(); const o = s.api.loadSnap(); assert.equal(o.mode, 'key'); assert.equal(o.videos[0].key, 'v1');
  const t = sandbox(''); assert.equal(t.api.snapMode(), 'anon'); t.ctx.S.meta.authed = true; assert.equal(t.api.snapMode(), 'session');
});
test('rejects stale, future, malformed and empty snapshots', () => {
  const s = sandbox('K'); s.api.saveSnap(); const now = Date.now();
  assert.equal(s.api.loadSnap(now + s.api.SNAP_MAX_AGE + 1000), null, 'stale');
  assert.equal(s.api.loadSnap(now - 120000), null, 'future');
  for (const bad of ['{', 'null', '[]', '{"ts":1}', JSON.stringify({ ts: now, mode: 'anon', meta: { domains: [] }, videos: [], news: [] })]) { s.store.set('rilzat:snap', bad); assert.equal(s.api.loadSnap(), null, bad); }
});
test('a key snapshot is not shown after the key is removed; clearSnap wipes it', () => {
  const s = sandbox('K'); s.api.saveSnap(); s.ctx.storedKey = () => ''; assert.equal(s.api.loadSnap(), null);
  const t = sandbox('K'); t.api.saveSnap(); t.api.clearSnap(); assert.equal(t.store.has('rilzat:snap'), false);
});
test('nothing saved when there are no videos or the snapshot is too big', () => {
  const s = sandbox('K'); s.ctx.S.items.videos = []; s.api.saveSnap(); assert.equal(s.store.has('rilzat:snap'), false);
  const t = sandbox('K'); t.ctx.S.items.videos = [{ key: 'x'.repeat(1.6e6) }]; t.api.saveSnap(); assert.equal(t.store.has('rilzat:snap'), false);
});
test('snapshot is cleared on del-key, logout and both 403 key-removal paths', () => {
  assert.ok(/case 'del-key':[^;]*;\s*clearSnap\(\)/.test(app));
  assert.ok(/case 'logout':[^\n]*clearSnap\(\)/.test(app));
  assert.equal((app.match(/localStorage\.removeItem\('voteKey'\); clearSnap\(\)/g) || []).length, 3);
});
test('v34 stale-while-revalidate: boot paints the snapshot at once (no wait); the "server waking" toast only if meta is still missing after SNAP_WAIT_MS', () => {
  assert.ok(/SNAP_WAIT_MS = 2500/.test(app));
  const boot = app.match(/async function boot\(\) \{[\s\S]*?\n\}/)[0];
  assert.ok(/if \(snap\) \{\s*if \(paintSnap\(snap, metaP\)\) \{ clearInterval\(tick\); return refreshAfterSnap\(metaP\)/.test(boot));
  assert.ok(!/Promise\.race/.test(boot), 'no race/wait before painting the saved feed');
  const ps = app.match(/function paintSnap\(snap, metaP\) \{[\s\S]*?\n\}/)[0];
  assert.ok(/setTimeout\(\(\) => \{ if \(!done\) wakeChip\(true, [^)]*\); \}, SNAP_WAIT_MS\)/.test(ps)); // v37: مؤشر صغير ما يحبسش (بدل toast)
  assert.ok(/metaP\.then\(\(\) => \{ done = true; wakeChip\(false\); \}/.test(ps));
});
