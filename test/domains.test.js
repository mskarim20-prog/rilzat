'use strict';
const test = require('node:test'); const assert = require('node:assert');
const D = require('../lib/domains');
const CORE = [['fin', 'المال'], ['cam', 'كاميرات'], ['ai', 'ذكاء']];
const ACC = [
  { platform: 'youtube', channelId: 'UCcam0001', name: 'Cam One', domain: 'cam' },
  { platform: 'youtube', channelId: 'UCcam0002', name: 'Cam Two', domain: 'cam' },
  { platform: 'youtube', channelId: 'UCfin0001', name: 'Fin One', domain: 'fin' },
  { platform: 'tiktok', account: 'x', name: 'Tik', domain: 'cam' },
];
const base = {}; for (const a of ACC) if (a.platform === 'youtube' && !base[a.channelId]) base[a.channelId] = a.domain;
const baseOf = (c) => base[c];
const fresh = () => D.normalize({ list: [{ code: 'u_abc', name: 'تغليف', keywords: ['pack'], channels: [{ channelId: 'UCcust001', name: 'Pack Ch' }], status: 'done' }] });

test('normalize keeps old {list} shape compatible', () => {
  const s = D.normalize({ list: [{ code: 'u_x', name: 'x' }] });
  assert.deepStrictEqual(s.settings, {}); assert.deepStrictEqual(s.order, []); assert.strictEqual(s.list.length, 1);
  assert.deepStrictEqual(D.normalize(null).list, []); assert.deepStrictEqual(D.normalize([1]).list, []);
});

test('all(): default order is core then custom; core names can be overridden; flags', () => {
  const s = fresh();
  assert.deepStrictEqual(D.all(CORE, s).map((x) => x.code), ['fin', 'cam', 'ai', 'u_abc']);
  assert.strictEqual(D.all(CORE, s)[3].core, false);
  assert.ok(D.edit(CORE, s, 'cam', { name: 'مراقبة' }).ok);
  assert.strictEqual(D.all(CORE, s).find((x) => x.code === 'cam').name, 'مراقبة');
});

test('edit: validates names, keywords; core cannot take keywords; reset core name', () => {
  const s = fresh();
  assert.strictEqual(D.edit(CORE, s, 'nope', { name: 'ab' }).status, 404);
  assert.strictEqual(D.edit(CORE, s, 'constructor', { name: 'ab' }).status, 404, 'prototype keys are not domains');
  for (const bad of ['', 'a', ' ', 'x'.repeat(81), 5, null, '<b>x</b>', 'a\u0000b']) assert.strictEqual(D.edit(CORE, s, 'u_abc', { name: bad }).error, 'name', JSON.stringify(bad));
  assert.strictEqual(D.edit(CORE, s, 'u_abc', {}).error, 'nothing');
  assert.ok(D.edit(CORE, s, 'u_abc', { name: '  مواد   التغليف ' }).ok);
  assert.strictEqual(s.list[0].name, 'مواد التغليف');
  assert.ok(D.edit(CORE, s, 'u_abc', { keywords: ['a', ' b '] }).ok); assert.deepStrictEqual(s.list[0].keywords, ['a', 'b']);
  assert.strictEqual(D.edit(CORE, s, 'u_abc', { keywords: 'str' }).error, 'keywords');
  assert.strictEqual(D.edit(CORE, s, 'u_abc', { keywords: [1] }).error, 'keywords');
  assert.strictEqual(D.edit(CORE, s, 'u_abc', { keywords: ['1', '2', '3', '4', '5', '6'] }).error, 'keywords');
  assert.strictEqual(D.edit(CORE, s, 'fin', { keywords: ['x'] }).error, 'keywords-core');
  assert.strictEqual(D.edit(CORE, s, 'fin', { name: null }).error, 'name' === 'x' ? '' : undefined, 'null on core resets (ok)');
  D.edit(CORE, s, 'fin', { name: 'مالية' }); assert.strictEqual(D.all(CORE, s)[0].name, 'مالية');
  assert.ok(D.edit(CORE, s, 'fin', { name: null }).ok); assert.strictEqual(D.all(CORE, s)[0].name, 'المال');
  assert.strictEqual(D.edit(CORE, s, 'u_abc', { name: null }).error, 'name', 'custom needs a real name');
});

test('reorder: valid order sticks; unknown/dup/empty/oversize rejected and state untouched', () => {
  const s = fresh();
  assert.ok(D.reorder(CORE, s, ['u_abc', 'ai']).ok);
  assert.deepStrictEqual(D.all(CORE, s).map((x) => x.code), ['u_abc', 'ai', 'fin', 'cam']);
  const before = JSON.stringify(s);
  for (const bad of [[], 'fin', ['fin', 'fin'], ['zzz'], ['fin', 5], null, Array(101).fill('fin'), ['__proto__']]) assert.strictEqual(D.reorder(CORE, s, bad).error, 'order');
  assert.strictEqual(JSON.stringify(s), before);
  D.prune(s, 'u_abc'); assert.ok(!s.order.includes('u_abc'));
});

test('archive/restore works for core and custom, is reversible and validated', () => {
  const s = fresh();
  assert.ok(D.setArchived(CORE, s, 'fin', true).ok); assert.strictEqual(D.all(CORE, s)[0].archived, true);
  assert.ok(D.isHidden(s, { domain: 'fin', title: 't' }));
  assert.ok(!D.isHidden(s, { domain: 'cam', title: 't' }));
  assert.ok(D.setArchived(CORE, s, 'fin', false).ok); assert.strictEqual(D.all(CORE, s)[0].archived, false);
  assert.ok(!D.isHidden(s, { domain: 'fin' }));
  assert.ok(D.setArchived(CORE, s, 'u_abc', true).ok); assert.strictEqual(D.setArchived(CORE, s, 'u_zzz', true).status, 404);
});

test('sources(): catalog by base domain (youtube only) + discovered; null for unknown', () => {
  const s = fresh();
  assert.deepStrictEqual(D.sources(CORE, s, 'cam', ACC, baseOf).map((x) => x.channelId), ['UCcam0001', 'UCcam0002']);
  assert.deepStrictEqual(D.sources(CORE, s, 'u_abc', ACC, baseOf).map((x) => [x.channelId, x.origin]), [['UCcust001', 'discovered']]);
  assert.strictEqual(D.sources(CORE, s, 'nope', ACC, baseOf), null);
});

test('mute / unmute / remove / restore: state machine, validation, effect on isHidden', () => {
  const s = fresh(); const set = (code, ch, a) => D.setSource(CORE, s, code, ch, a, ACC, baseOf);
  const st = (code, ch) => D.sources(CORE, s, code, ACC, baseOf).find((x) => x.channelId === ch).status;
  assert.ok(set('cam', 'UCcam0001', 'mute').ok); assert.strictEqual(st('cam', 'UCcam0001'), 'muted');
  assert.ok(D.isHidden(s, { domain: 'cam', channelId: 'UCcam0001' }));
  assert.ok(!D.isHidden(s, { domain: 'cam', channelId: 'UCcam0002' }), 'other sources untouched');
  assert.ok(!D.isHidden(s, { domain: 'fin', channelId: 'UCcam0001' }), 'scoped to the domain');
  assert.ok(set('cam', 'UCcam0001', 'unmute').ok); assert.strictEqual(st('cam', 'UCcam0001'), 'active'); assert.ok(!s.settings.cam.sources);
  assert.ok(set('cam', 'UCcam0002', 'remove').ok); assert.strictEqual(st('cam', 'UCcam0002'), 'removed');
  assert.strictEqual(set('cam', 'UCcam0002', 'mute').status, 409, 'cannot mute a removed source');
  assert.strictEqual(set('cam', 'UCcam0002', 'unmute').status, 409);
  assert.ok(D.isHidden(s, { domain: 'cam', channelId: 'UCcam0002' }));
  assert.ok(set('cam', 'UCcam0002', 'restore').ok); assert.strictEqual(st('cam', 'UCcam0002'), 'active');
  assert.ok(set('u_abc', 'UCcust001', 'remove').ok); assert.strictEqual(st('u_abc', 'UCcust001'), 'removed');
  assert.strictEqual(set('cam', 'UCfin0001', 'mute').status, 404, 'channel not listed under that domain');
  assert.strictEqual(set('cam', '../x', 'mute').error, 'channel');
  assert.strictEqual(set('cam', '__proto__', 'mute').status, 404);
  assert.strictEqual(set('cam', 'UCcam0001', 'explode').error, 'action');
  assert.strictEqual(set('cam', 'UCcam0001', 'toString').error, 'action', 'inherited keys are not actions');
  assert.strictEqual(set('zzz', 'UCcam0001', 'mute').status, 404);
  assert.deepStrictEqual(Object.keys(Object.prototype), [], 'no prototype pollution');
});

test('cleanName/cleanKeywords reject markup and controls; quotes and ampersands stay as data (escaped only at display)', () => {
  assert.strictEqual(D.cleanName('<b>كاميرات</b>'), null);
  assert.strictEqual(D.cleanName('ab\x00c'), null);
  assert.strictEqual(D.cleanName('مال & أعمال "خاص"'), 'مال & أعمال "خاص"');
  assert.strictEqual(D.cleanKeywords(['<script>']), null);
  assert.strictEqual(D.cleanKeywords(['ok', 'a<b']), null);
  assert.deepStrictEqual(D.cleanKeywords(['Q&A', 'pack "pro"']), ['Q&A', 'pack "pro"']);
  const s = D.normalize({ list: [{ code: 'u_abc', name: 'تغليف', keywords: [], channels: [], status: 'done' }] });
  const CORE = [['fin', 'المال'], ['cam', 'كاميرات'], ['ai', 'ذكاء']];
  assert.strictEqual(D.edit(CORE, s, 'u_abc', { keywords: ['<x>'] }).error, 'keywords');
  assert.ok(D.edit(CORE, s, 'u_abc', { name: 'تغليف & طباعة' }).ok);
  assert.strictEqual(s.list[0].name, 'تغليف & طباعة');
});
