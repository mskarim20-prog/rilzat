'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const attrs = (act) => [...app.matchAll(new RegExp(`<[^>]*data-act="${act}"[^>]*>`, 'g'))].map((m) => m[0]);
test('like, dislike and save always have aria-label and aria-pressed', () => {
  for (const act of ['like', 'dislike', 'save']) {
    const ms = attrs(act); assert.ok(ms.length >= 2, act + ' missing');
    for (const t of ms) {
      assert.ok(/aria-label="[^"]+"/.test(t), 'label: ' + t);
      assert.ok(/aria-pressed="/.test(t), 'pressed: ' + t);
    }
  }
});
test('icon-only share and comments have aria-label', () => {
  for (const act of ['share', 'comments']) {
    for (const t of attrs(act)) assert.ok(/aria-label="[^"]+"/.test(t), t);
  }
});
test('login password field has an accessible name', () => {
  assert.ok(/id="login-pass"[^>]*aria-label="كلمة السر"/.test(app));
});
test('priority +/− controls name the domain', () => {
  const ms = attrs('prio'); assert.ok(ms.length >= 2);
  for (const t of ms) assert.ok(/aria-label="(نقص|زيد) أولوية/.test(t), t);
});
test('captions toggle exposes pressed state', () => {
  const t = attrs('cc')[0] || ''; assert.ok(/aria-pressed="/.test(t), t);
});
test('document language and icon-only play control', () => {
  assert.ok(html.includes('lang="ar"') && html.includes('dir="rtl"'));
  assert.ok(/data-nav="play"[^>]*aria-label="شغّل \/ وقّف"/.test(html));
  assert.ok(/id="play-ico"[^>]*aria-hidden="true"/.test(html));
});
test('setCap keeps CC aria-pressed in sync after toggle', () => {
  const i = app.indexOf("const cc = $('.cb.cc', el);");
  assert.ok(i > 0, 'setCap CC line missing');
  const chunk = app.slice(i, i + 200);
  assert.ok(chunk.includes("setAttribute('aria-pressed'"), chunk);
});

test('bottom sheet is a real modal: inert when closed, focus moves in, Tab trapped, Escape closes, focus restored', () => {
  assert.ok(/<section id="sheet"[^>]*aria-labelledby="sheet-title"[^>]*\binert\b/.test(html), 'closed by default (inert) + labelled');
  const open = app.slice(app.indexOf('function openSheet'), app.indexOf('function closeSheet'));
  assert.ok(open.includes("$('#sheet').inert = false") && open.includes('S._opener = document.activeElement') && open.includes("$('#sheet-close')") && open.includes('.focus('), 'openSheet moves focus in and remembers opener');
  assert.ok(/e\.key === 'Escape'[^]*closeSheet\(\)/.test(open), 'Escape closes');
  assert.ok(/e\.key !== 'Tab'/.test(open) && /e\.shiftKey/.test(open) && /first\.focus\(\)/.test(open) && /last\.focus\(\)/.test(open), 'Tab wraps inside the sheet');
  const close = app.slice(app.indexOf('function closeSheet'), app.indexOf('function closeSheet') + 900);
  assert.ok(close.includes("$('#sheet').inert = true") && close.includes('o.focus('), 'closeSheet re-inerts and restores focus');
});
