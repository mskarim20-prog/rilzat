'use strict';
// v30: السحب بين الفيديوهات كيما التيك توك. iframe من دومين آخر (TikTok/Instagram) يبلع اللمسة => لازم شريطين شفافين + غطاء، والسحبة القصيرة لازم تبدّل.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const rd = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const app = rd('app.js'), css = rd('app.css');

test('feed keeps TikTok-style snapping: y mandatory, full-height slides, stop always, contained overscroll', () => {
  assert.match(css, /\.feed\{[^}]*overflow-y:scroll;[^}]*scroll-snap-type:y mandatory;[^}]*overscroll-behavior-y:contain/);
  assert.match(css, /\.slide\{[^}]*height:100dvh;[^}]*scroll-snap-align:start;[^}]*scroll-snap-stop:always/);
});
test('embed cards (cross-origin iframe) get swipe bands + cover that keep vertical pan on the feed', () => {
  assert.match(app, /class="emb"><\/div><div class="swc">[\s\S]*data-act="emb-go"[\s\S]*<div class="swb t" aria-hidden="true"><\/div><div class="swb b" aria-hidden="true"><\/div>/);
  assert.match(css, /\.swb\{[^}]*z-index:5;[^}]*touch-action:pan-y/);
  assert.match(css, /\.swc\{[^}]*z-index:5;[^}]*touch-action:pan-y/);
  assert.match(css, /\.slide\.tt-i \.swc\{display:none\}/);
  assert.ok(app.includes("case 'emb-go'") && app.includes("classList.add('tt-i')"));
  const z = (sel) => +css.match(new RegExp(sel.replace(/[.]/g, '\\.') + '\\{[^}]*z-index:(\\d+)'))[1];
  assert.ok(z('.swb') > z('.emb') && z('.swc') > z('.emb'), 'bands and cover must sit above the iframe');
});
test('embed is scaled to fit between top bar and the info block (no overlap, no inner scroll)', () => {
  assert.match(app, /function fitEmb\(el\)/); assert.ok(app.includes("setProperty('--embB'") && app.includes("setProperty('--es'"));
  assert.match(app, /iframe src="\$\{esc\(socialEmbed\(it\)\)\}"[^`]*<\/iframe>`;\s*fitEmb\(el\);/);
  assert.match(css, /\.emb\{[^}]*bottom:var\(--embB,/); assert.match(css, /\.emb iframe\{[^}]*scale\(var\(--es/);
});
test('a clear short swipe (>=40px) advances one video even when native snap returns to the same one', () => {
  assert.ok(app.includes("f.addEventListener('touchend'") && app.includes('Math.abs(dy) < 40'));
  assert.ok(app.includes("goTo(next, true)") && app.includes('d.i + (dy < 0 ? 1 : -1)'));
  assert.ok(app.includes('if (Math.round(st / h) !== d.i) return;'), 'must not double-advance after a native snap');
});
test('no overlay is left capturing touches on YouTube cards (hold layer keeps pan-y)', () => {
  assert.match(css, /\.hold\{[^}]*touch-action:pan-y/);
  const yt = app.match(/\$\{!yt \? '([^']*)' : ''\}/)[1]; assert.ok(yt.includes('swc') && yt.includes('emb'), 'covers only for non-YouTube slides');
});
test('version bumped to v32 everywhere', () => {
  assert.match(rd('sw.js'), /const V = 'rilzat-v34'/); assert.ok(rd('index.html').includes('app.js?v=34') && rd('index.html').includes('app.css?v=34'));
  assert.ok(app.includes("const APP_V = 'v34'") && app.includes('ريلزات v34'));
});
