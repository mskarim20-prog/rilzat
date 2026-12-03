'use strict';
// المشاريع والأهداف (F-25/F-21): مبنية ومطفية، بلا اختيار تخزين
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const PJ = require('../lib/projects');

test('pure ops: create/add/task/toggle/kpi/remove/delete; input never mutated; limits; progress from recorded data only', () => {
  let d = PJ.empty(); const snap = JSON.stringify(d);
  let r = PJ.apply(d, { action: 'create', name: 'VORTECH' }); assert.ok(r.ok); assert.strictEqual(JSON.stringify(d), snap, 'input not mutated'); d = r.data;
  assert.strictEqual(PJ.apply(d, { action: 'create', name: 'vortech' }).error, 'dup');
  assert.strictEqual(PJ.apply(d, { action: 'create', name: '<>' }).error, 'name');
  const id = d.projects[0].id;
  assert.deepStrictEqual(PJ.progress(d.projects[0]), { tasksPct: null, kpisPct: null, overallPct: null }, 'no fake progress');
  d = PJ.apply(d, { action: 'add', id, list: 'goals', text: '<b>بيع 50 كاميرا</b>' }).data; assert.strictEqual(d.projects[0].goals[0].text, 'bبيع 50 كاميرا/b');
  assert.strictEqual(PJ.apply(d, { action: 'add', id, list: 'evil', text: 'x' }).error, 'list');
  d = PJ.apply(d, { action: 'task', id, text: 'a' }).data; d = PJ.apply(d, { action: 'task', id, text: 'b' }).data;
  d = PJ.apply(d, { action: 'toggle', id, itemId: d.projects[0].tasks[0].id }).data;
  d = PJ.apply(d, { action: 'kpi', id, name: 'طلبات', target: 40, current: 10 }).data;
  assert.strictEqual(PJ.apply(d, { action: 'kpi', id, name: 'x', target: 0, current: 1 }).error, 'kpi');
  assert.deepStrictEqual(PJ.progress(d.projects[0]), { tasksPct: 50, kpisPct: 25, overallPct: 38 });
  d = PJ.apply(d, { action: 'kpi', id, name: 'طلبات', target: 40, current: 60 }).data; assert.strictEqual(d.projects[0].kpis.length, 1, 'kpi upsert'); assert.strictEqual(PJ.progress(d.projects[0]).kpisPct, 100, 'capped at 100');
  d = PJ.apply(d, { action: 'remove', id, list: 'goals', itemId: d.projects[0].goals[0].id }).data; assert.strictEqual(d.projects[0].goals.length, 0);
  for (let i = 0; i < 19; i++) d = PJ.apply(d, { action: 'create', name: 'p' + i }).data;
  assert.strictEqual(PJ.apply(d, { action: 'create', name: 'one too many' }).error, 'full');
  d = PJ.apply(d, { action: 'delete', id }).data; assert.ok(!d.projects.some((p) => p.id === id));
  assert.strictEqual(PJ.apply(d, { action: 'nope' }).error, 'action');
  assert.deepStrictEqual(PJ.TEMPLATES, ['GARDEX', 'DILAN', 'VORTECH', 'GDX-CONNECT']);
});

test('flag: disabled by default; enabled without a chosen store stays disabled; only non-persistent memory exists', () => {
  assert.deepStrictEqual(PJ.adapterFrom({}), { enabled: false, reason: 'disabled' });
  assert.deepStrictEqual(PJ.adapterFrom({ PROJECTS_ENABLED: '1' }), { enabled: false, reason: 'no-store' });
  assert.deepStrictEqual(PJ.adapterFrom({ PROJECTS_ENABLED: '1', PROJECTS_STORE: 'upstash' }), { enabled: false, reason: 'no-store' });
  const a = PJ.adapterFrom({ PROJECTS_ENABLED: '1', PROJECTS_STORE: 'memory' }); assert.ok(a.enabled && a.adapter.persistent === false);
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'projects.js'), 'utf8');
  assert.ok(!/require\(['"]\.\/(store|kv)['"]\)/.test(src), 'no persistent store wired in');
});

test('API: default off (404 for all, meta flag false); memory preview is owner-only and lost on restart', async () => {
  const { startServer, tmp, KEY } = require('./harness');
  const dir = tmp('rilzat-p11-'); fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ videos: [], news: [] }));
  let s = startServer(8837, dir);
  try {
    await s.ready(); const sess = await s.login();
    for (const h of [{}, { 'x-vote-key': KEY }, sess]) assert.strictEqual((await s.call('/api/projects', { headers: h })).status, 404);
    assert.strictEqual((await s.call('/api/meta', { headers: sess })).body.features.projects, false);
    await s.stop();
    s = startServer(8837, dir, { PROJECTS_ENABLED: '1' }); await s.ready();
    assert.strictEqual((await s.call('/api/projects', { headers: await s.login() })).body.reason, 'no-store');
    await s.stop();
    s = startServer(8837, dir, { PROJECTS_ENABLED: '1', PROJECTS_STORE: 'memory' }); await s.ready(); let ss = await s.login();
    assert.strictEqual((await s.call('/api/meta')).body.features.projects, true);
    for (const h of [{}, { 'x-vote-key': KEY }]) { assert.strictEqual((await s.call('/api/projects', { headers: h })).status, 403); assert.strictEqual((await s.post(h, '/api/projects', { action: 'create', name: 'X' })).status, 403); }
    let r = await s.post(ss, '/api/projects', { action: 'create', name: 'GARDEX' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.persistent, false); assert.strictEqual(r.body.projects.length, 1);
    assert.strictEqual((await s.post(ss, '/api/projects', { action: 'create', name: 'GARDEX' })).status, 400);
    await s.stop();
    s = startServer(8837, dir, { PROJECTS_ENABLED: '1', PROJECTS_STORE: 'memory' }); await s.ready(); ss = await s.login();
    assert.strictEqual((await s.call('/api/projects', { headers: ss })).body.projects.length, 0, 'memory preview does not persist');
  } finally { await s.stop(); }
});

test('UI: projects entry only when the server flag is on; preview warning shown', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(app.includes("S.meta.features && S.meta.features.projects ? '<div class=\"set\"><div>🗂 المشاريع والأهداف"));
  assert.ok(app.includes("case 'projects': openProjects()") && app.includes('d.persistent ?'));
});
