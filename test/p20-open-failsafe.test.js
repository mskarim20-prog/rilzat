'use strict';
// "App doesn't open on the phone": no render-blocking external CSS, poisoned local data can't freeze the splash, visible repair path.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
test('index.html has no render-blocking external stylesheet (Google Fonts hanging gave a white screen); v34: no web font at all, system Arabic stack', () => {
  assert.ok(!/<link[^>]+rel="stylesheet"[^>]+href="https?:/i.test(html), 'external stylesheet in <head> blocks first paint');
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(app + html), 'no Google Fonts request');
  assert.ok(/--f:system-ui[^;]*"Noto Sans Arabic"/.test(fs.readFileSync(path.join(__dirname, '../public/app.css'), 'utf8')));
  assert.ok(/<link rel="stylesheet" href="\/app\.css\?v=\d+">/.test(html));
});
function load(names) { // extract top-level helper functions from app.js
  const ctx = {}; vm.createContext(ctx);
  for (const n of names) { const m = app.match(new RegExp(`function ${n}\\([^)]*\\) \\{[^\\n]*\\}`)); assert.ok(m, n); vm.runInContext(m[0], ctx); }
  return ctx;
}
test('normSaved / plainObj tolerate any stored shape', () => {
  const c = load(['plainObj', 'normSaved']);
  for (const bad of [{}, null, 'x', 5, [null, 1, {}], undefined]) { const r = c.normSaved(bad); assert.ok(Array.isArray(r)); assert.ok(r.every((x) => typeof x.key === 'string')); }
  assert.equal(JSON.stringify(c.normSaved([{ key: 'a' }, null, { key: 3 }])), '[{"key":"a"}]');
  assert.equal(JSON.stringify(c.plainObj(null)), '{}'); assert.equal(JSON.stringify(c.plainObj([1])), '{}'); assert.equal(c.plainObj({ a: 1 }).a, 1);
  assert.ok(app.includes("saved: normSaved(LS.get('rilzat:saved', []))") && app.includes("plainObj(LS.get('rilzat:settings', {}))"));
  assert.ok(app.includes('if (Array.isArray(items)) { S.saved = normSaved(items)'));
});
test('uncaught error or rejection while the splash is up shows the message and a repair button; repair keeps the vote key', () => {
  assert.ok(/window\.addEventListener\('error'/.test(app) && /window\.addEventListener\('unhandledrejection'/.test(app));
  assert.ok(/function splashFail\(err\)[\s\S]*splash-retry[\s\S]*S\._repair = true/.test(app));
  const r = app.match(/async function repairApp\(\) \{[\s\S]*?\n\}/)[0];
  assert.ok(r.includes("'rilzat:snap'") && r.includes('caches.delete') && r.includes('unregister') && r.includes('location.reload()'));
  assert.ok(!r.includes('voteKey') && !r.includes("'rilzat:saved'"), 'repair must not delete the vote key or saved items');
  assert.ok(/addEventListener\('click', \(\) => \{ if \(S\._repair\)/.test(app));
});
test('a snapshot that cannot be painted is dropped and boot falls back to waiting for the server; snapshot is saved only after a successful render', () => {
  assert.ok(/function paintSnap\(snap, metaP\) \{\s*try \{[\s\S]*renderAll\(\);\s*\} catch \(e\) \{ return false; \}/.test(app));
  assert.ok(/if \(paintSnap\(snap, metaP\)\) \{[^}]*\}\s*clearSnap\(\);/.test(app));
  const boot = app.match(/async function boot\(\) \{[\s\S]*?\n\}/)[0];
  assert.ok(boot.indexOf('renderAll();') < boot.indexOf('saveSnap();'), 'saveSnap after renderAll');
});
