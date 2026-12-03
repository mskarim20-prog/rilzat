'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
function harness() {
  const a = app.indexOf('const retryable ='), b = app.indexOf('const topicOk', a);
  assert.ok(a >= 0 && b > a);
  let resolveNews, rejectNews, key = 'K';
  const pending = new Promise((resolve, reject) => { resolveNews = resolve; rejectNews = reject; });
  const S = { meta: { authed: true }, items: { videos: [], news: [] }, tab: 'videos' };
  const calls = [];
  const ctx = { S, api: (url) => { calls.push(url); return url.endsWith('news') ? pending : Promise.resolve([{ key: 'video' }]); }, feedOpt: () => ({}), storedKey: () => key, updateBadges() {}, renderNews() {}, toast() {}, localStorage: { removeItem() { key = ''; } } };
  vm.createContext(ctx);
  vm.runInContext(app.slice(a,b) + '\nthis.run = loadFeeds;', ctx);
  return { S, run: ctx.run, resolveNews, rejectNews, calls, setKey(k) { key = k; } };
}
const drain = () => new Promise(resolve => setImmediate(resolve));
test('video startup does not wait for pending news; news arrives separately', async () => {
  const h = harness(); await h.run();
  assert.equal(h.S.items.videos[0].key, 'video'); assert.equal(h.S.items.news.length, 0);
  h.resolveNews([{ key: 'news' }]); await drain(); assert.equal(h.S.items.news[0].key, 'news');
  assert.equal(h.calls.length, 2);
});
test('late news from an old key is discarded', async () => {
  const h = harness(); await h.run(); h.setKey('new'); h.resolveNews([{ key: 'private' }]); await drain(); assert.equal(h.S.items.news.length, 0);
});
test('late authenticated news is discarded after logout on the same metadata object', async () => {
  const h = harness(); await h.run(); h.S.meta.authed = false; h.resolveNews([{ key: 'private' }]); await drain(); assert.equal(h.S.items.news.length, 0);
});
test('failure of news never clears the successfully loaded video list', async () => {
  const h = harness(); h.rejectNews(new Error('offline')); await h.run(); await drain(); assert.equal(h.S.items.videos[0].key, 'video');
});
test('background images are deferred; activation checks generation and current tab', () => {
  assert.ok(app.includes('data-bg="${esc(thumb)}"'));
  assert.ok(!app.includes('style="background-image:url(\'${thumb}\')"'));
  assert.match(app, /Math\.abs\(j - i\) > 1/);
  assert.ok(app.includes("S.tab !== 'videos' || S.idx !== i || S._activation !== generation"));
  assert.ok(app.includes("$$('#feed .emb iframe').forEach((el) => el.remove())"));
});
