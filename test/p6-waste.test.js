'use strict';
// مكافحة تضييع الوقت (F-06): منطق صافي + ربط الواجهة
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = require('../public/waste.js');

test('waste: 3 similar in a row → once; different breaks the run', () => {
  const a = { channelId: 'UC1', title: 'كيفاش تبدا مشروع تربية الدجاج' };
  const b = { channelId: 'UC1', title: 'شحال يربح مشروع' };
  const c = { channelId: 'UC2', title: 'تربية الدجاج في البيت مشروع مربح' };
  const d = { channelId: 'UC3', title: 'Python for beginners' };
  assert.strictEqual(W.check([a, b]), null, 'needs 3');
  assert.strictEqual(W.check([a, b, { ...a }]), 'channel');
  assert.strictEqual(W.check([b, a, c]), 'topic', 'same channel then similar title');
  assert.strictEqual(W.check([a, b, d]), null);
  assert.strictEqual(W.check([a, d, b]), null);
  assert.strictEqual(W.similar({ title: 'the of and' }, { title: 'the of and' }), false, 'stopwords only ≠ similar');
});

test('waste: nextDifferent prefers another domain, then any non-similar, else -1', () => {
  const last = { channelId: 'UC1', title: 'تربية الدجاج', domain: 'agri' };
  const list = [last, { channelId: 'UC1', title: 'x', domain: 'agri' }, { channelId: 'UC9', title: 'زراعة الطماطم', domain: 'agri' }, { channelId: 'UC8', title: 'Excel', domain: 'tech' }];
  assert.strictEqual(W.nextDifferent(list, 0, last), 3);
  assert.strictEqual(W.nextDifferent(list.slice(0, 3), 0, last), 2);
  assert.strictEqual(W.nextDifferent(list.slice(0, 2), 0, last), -1);
});

test('waste: UI wiring (loaded before app.js, cached by SW, once per session, ≥5s)', () => {
  const pub = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
  const html = pub('index.html'), app = pub('app.js'), sw = pub('sw.js');
  assert.ok(html.indexOf('/waste.js?v=') > 0 && html.indexOf('/waste.js?v=') < html.indexOf('/app.js?v='));
  assert.ok(/'\/waste\.js\?v=\d+'/.test(sw));
  assert.ok(/S\._wasteShown/.test(app) && /ms < 5000/.test(app) && /waste-go/.test(app) && /waste-no/.test(app));
  assert.ok(app.includes("el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'false')") && /aria-describedby', 'waste-msg'/.test(app) && /waste-go\]'\)\.focus/.test(app) && /Escape/.test(app) && /function wasteClose/.test(app), 'a11y: focus moves in, Escape closes, focus restored');
});
