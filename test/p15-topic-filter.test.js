'use strict';
// F-31: فلتر الموضوع في الفيد — نشغّلو الكود الحقيقي (topicOk + filtered) في vm بلا متصفح، ومن بعد نتأكدو من الربط.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');

function load() {
  const a = app.indexOf('const topicOk'), b = app.indexOf('function setTopic');
  assert.ok(a > 0 && b > a, 'filter code present');
  const ctx = { isSeen: () => false, badIds: () => ({}), S: { domain: 'all', topic: null, tab: 'videos', items: { videos: [
    { key: 'v1', domain: 'cam', entities: [{ k: 'cctv', label: 'كاميرات' }, { k: 'china', label: 'الصين' }] },
    { key: 'v2', domain: 'cam', entities: [{ k: 'alarm', label: 'إنذار' }] },
    { key: 'v3', domain: 'biz', entities: [{ k: 'china', label: 'الصين' }] },
    { key: 'v4', domain: 'biz' }], news: [{ key: 'n1', domain: 'biz', entities: [{ k: 'china', label: 'الصين' }] }] } } };
  vm.createContext(ctx); vm.runInContext(app.slice(a, b) + '\nthis.filtered = filtered; this.topicOk = topicOk;', ctx);
  return ctx;
}

test('topic filter keeps only items tagged with that topic; combines with domain; null = everything', () => {
  const c = load(); const keys = (t) => c.filtered(t).map((x) => x.key).join(',');
  assert.strictEqual(keys(), 'v1,v2,v3,v4');
  c.S.topic = { k: 'china', label: 'الصين' }; assert.strictEqual(keys(), 'v1,v3'); assert.strictEqual(keys('news'), 'n1');
  c.S.domain = 'cam'; assert.strictEqual(keys(), 'v1', 'domain AND topic');
  c.S.topic = { k: 'solar' }; assert.strictEqual(keys(), '', 'no match -> empty, never falls back silently');
  assert.strictEqual(c.topicOk({ key: 'x' }), false, 'untagged item excluded while a topic is on');
});

test('wiring: chips in "why" + report topic map are buttons; pill with clear; refreshUpcoming respects filter; empty state offers clear', () => {
  assert.ok(app.includes('data-act="topic" data-k="${esc(e.k)}" data-l="${esc(e.label)}"'), 'why-sheet chips');
  assert.ok(app.includes('${t.available > 0 ? `<button class="vchip" data-act="topic" data-k="${esc(t.k)}"'), 'report rows tappable only if available');
  assert.ok(app.includes("case 'topic': setTopic({ k: b.dataset.k, label: b.dataset.l }); break;") && app.includes("case 'clear-topic': setTopic(null); break;"));
  assert.ok(app.includes('data-act="clear-topic" aria-label="نحّي فلتر الموضوع"'), 'pill clear button');
  assert.ok(app.includes("(S.domain === 'all' || x.domain === S.domain) && topicOk(x));"), 'upcoming refresh does not leak other topics');
  assert.ok(app.includes('<button class="pill" data-act="clear-topic">بيّن كلش</button>'), 'empty state has a way out');
  assert.ok(/button\.vchip\{[^}]*border:0/.test(fs.readFileSync(path.join(__dirname, '..', 'public/app.css'), 'utf8')));
});
