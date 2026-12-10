'use strict';
// v34: خفة كيما تطبيقات الفيديو القصير — قشور خفيفة للبطاقات البعيدة، مشغل يوتيوب واحد في البداية، الفيد المحفوظ يبان فورا، بلا خط ويب، شاشات أنظف
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const rd = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const app = rd('app.js'), css = rd('app.css'), html = rd('index.html'), sw = rd('sw.js');

test('far cards are empty shells; only current −1/+2 get the full card (hydrate) and far ones go back to shells', () => {
  assert.ok(app.includes("box.innerHTML = S.list.map(slideShell).join('');"), 'renderFeed draws shells, not ~110 full cards');
  const m = app.match(/const slideShell = \(it, i\) => `[^`]*`;/); assert.ok(m);
  const ctx = { esc: (s) => String(s).replace(/"/g, '&quot;') }; vm.createContext(ctx); vm.runInContext(m[0] + ';this.f=slideShell;', ctx);
  const yt = ctx.f({ platform: 'youtube', short: true, key: 'youtube:a"b' }, 5), lg = ctx.f({ platform: 'youtube', short: false, key: 'k' }, 1), tk = ctx.f({ platform: 'tiktok', key: 't' }, 2);
  assert.equal(yt, '<section class="slide short" data-i="5" data-key="youtube:a&quot;b"></section>');
  assert.ok(lg.includes('class="slide long"') && tk.includes('class="slide short"'));
  assert.ok(/function hydrate\(i\) \{[\s\S]*?if \(!el \|\| !it \|\| el\.dataset\.h\) return el;[\s\S]*?el\.replaceChildren\(\.\.\.full\.childNodes\); el\.dataset\.h = '1';/.test(app));
  assert.ok(/function dehydrateFar\(c\)[\s\S]*?Math\.abs\(i - c\) > KEEP && i !== S\.idx/.test(app), 'never empties the playing card');
  assert.ok(/function loadNear\(c\) \{[\s\S]*?const el = hydrate\(i\);[\s\S]*?dehydrateFar\(c\);\n\}/.test(app));
  assert.ok(app.includes("if (i === c) { im.loading = 'eager'; im.fetchPriority = 'high'; }"), 'current poster first');
  assert.ok(app.includes('loading="lazy" data-src="${thumb}"'), 'posters lazy + async decode');
});

test('list refreshes (votes, background feed refresh) append shells after the current card only', () => {
  assert.ok(/function replaceTail\(tail\) \{[\s\S]*?S\.list = S\.list\.slice\(0, S\.idx \+ 1\)\.concat\(tail\);[\s\S]*?slideShell\(it, S\.idx \+ 1 \+ j\)[\s\S]*?loadNear\(S\.idx\); preloadNext\(\);/.test(app));
  assert.ok(app.includes('replaceTail(tail);'), 'refreshUpcoming uses it');
  const r = app.match(/async function refreshAfterSnap\(metaP\) \{[\s\S]*?\n\}/)[0];
  assert.ok(r.includes("filtered('videos')[0].key === S.list[0].key) { replaceTail(filtered('videos').slice(1)); saveSnap(); return; }"), 'same first video keeps playing; no full re-render under the user');
});

test('one YouTube player at first; the second is created when idle, and every use of it is guarded', () => {
  assert.ok(app.includes('S.players = [await mkPlayer(0)];') && !app.includes('[await mkPlayer(0), await mkPlayer(1)]'));
  assert.ok(/requestIdleCallback[\s\S]{0,200}mkPlayer\(1\); S\.players\.push\(P2\)/.test(app));
  assert.ok(app.includes('if (other) { try { other.p.pauseVideo(); } catch {} other.wrap.classList.add(\'hide\'); }'));
  assert.ok(app.includes('const Q = S.players.find((x) => x !== S.active);\n  if (Q && (Q.loads || 0) >= RECYCLE_N)') && app.includes('if (Q && Q.vid !== n.id)'), 'preloadNext tolerates a single player');
});

test('no web font: no Google Fonts in page, app or service worker; old font cache is deleted', () => {
  for (const [n, s] of [['index.html', html], ['app.js', app], ['sw.js', sw]]) assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(s), n);
  assert.ok(sw.includes('ks.filter((k) => k !== V && k !== IMG)'), 'every old cache (incl. rilzat-fonts) is removed; v38 keeps only the poster cache');
  assert.ok(/<link rel="preconnect" href="https:\/\/i\.ytimg\.com">/.test(html) && /<link rel="dns-prefetch" href="https:\/\/www\.tiktok\.com">/.test(html));
});

test('splash is a skeleton card and keeps the ids boot() uses', () => {
  for (const id of ['splash', 'splash-msg', 'splash-time', 'splash-retry']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('class="sk-card"') && !html.includes('class="spin"'));
});

test('animations are transform/opacity only (no background-position or layout animation); no contain that would put the player above the overlay', () => {
  const kf = [...css.matchAll(/@keyframes\s+[\w-]+\{([^{}]*\{[^}]*\})+\}/g)].map((m) => m[0]);
  assert.ok(kf.length >= 1);
  for (const k of kf) assert.ok(!/background-position|width|height|top|left|margin/.test(k.replace(/@keyframes\s+[\w-]+/, '')), k);
  assert.ok(!/\.slide\{[^}]*contain:/.test(css), 'contain on .slide would make the YouTube iframe cover the rail/info');
  assert.ok(/\.feed\{[^}]*scroll-snap-type:y mandatory/.test(css));
});

test('card overlay is minimal: channel, 2-line title, one «علاش يفيدك» line, domain chip; no hashtags row, value box or «قناة» box', () => {
  const sl = app.match(/function slideHTML\(it, i\) \{[\s\S]*?\n\}/)[0];
  assert.ok(sl.includes('class="dchip" data-act="why"') && sl.includes('علاش يفيدك: ${esc(it.why)}') && sl.includes('من وصف الفيديو: ${esc(it.whyAuto)}'));
  assert.ok(!sl.includes('hashtags(it)') && !sl.includes('class="vchip') && !sl.includes('class="open"') && !sl.includes('class="av"'));
  assert.ok(sl.includes("(it.labels || []).map((l) => `<div class=\"warn\">⚠ ${esc(l.text)}</div>`)"), 'safety labels (e.g. crypto illegal in Algeria) still shown');
  assert.ok(/\.usef\{[^}]*-webkit-line-clamp:1/.test(css) && /\.title\{[^}]*-webkit-line-clamp:2/.test(css));
  assert.ok(!/box-shadow:-3px 0 0 #25f4ee/.test(css), 'own design, not another app\'s look');
  assert.ok(/\.rail \.rb\.cmt\{padding:0;border:0/.test(css), 'comments-list .cmt style does not leak into the rail');
});

test('v34 features still present in the current version (v35)', () => {
  assert.ok(app.includes("const APP_V = 'v38'") && app.includes('ريلزات v38') && /const V = 'rilzat-v38'/.test(sw));
  for (const f of ['app.css', 'app.js', 'waste.js']) assert.ok(html.includes(`/${f}?v=38`) && sw.includes(`/${f}?v=38`), f);
});
