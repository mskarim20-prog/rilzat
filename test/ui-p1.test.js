'use strict';
// واجهة إدارة المجالات والمصادر (P1): فحوصات ثابتة (بلا متصفح) على الربط والوصولية وRTL ونسخة SW.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const app = read('app.js'); const css = read('app.css'); const sw = read('sw.js'); const html = read('index.html');

test('SW version bumped to v11 consistently (sw.js, index.html, app label)', () => {
  assert.match(sw, /const V = 'rilzat-v37'/);
  // review #24 follow-up: v23 shipped with SW v23 but assets still ?v=22 — every version number must match the SW cache name
  const n = sw.match(/rilzat-v(\d+)/)[1];
  const vs = [...sw.matchAll(/\?v=(\d+)/g), ...html.matchAll(/\?v=(\d+)/g)].map((m) => m[1]);
  assert.ok(vs.length >= 6 && vs.every((v) => v === n), 'asset ?v= must equal SW version: ' + n + ' vs ' + vs.join(','));
  assert.ok(app.includes('ريلزات v' + n));
  assert.ok(!/v=10/.test(sw + html));
});

test('every management data-act used in templates has a click-handler case', () => {
  const used = new Set([...app.matchAll(/data-act="(dm-[a-z-]+|src-act|manage-domains|reload-domains-sheet)"/g)].map((m) => m[1]));
  for (const a of ['dm-up', 'dm-down', 'dm-edit', 'dm-save', 'dm-cancel', 'dm-reset-name', 'dm-sources', 'src-act', 'manage-domains']) assert.ok(used.has(a), 'template uses ' + a);
  const dyn = app.includes("'dm-restore' : 'dm-archive'");
  assert.ok(dyn, 'archive/restore rendered dynamically');
  for (const a of [...used, 'dm-archive', 'dm-restore']) assert.ok(new RegExp("case '" + a + "'").test(app), 'handler for ' + a);
});

test('management UI posts only to the session-only endpoints with the right actions', () => {
  for (const a of ["action: 'reorder'", "action: 'edit'", "action: on ? 'archive' : 'restore'"]) assert.ok(app.includes(a), a);
  assert.ok(app.includes("'/api/sources'") && app.includes("'/api/sources?domain='"));
  assert.ok(/mute.*unmute.*remove.*restore/s.test(app));
  assert.ok(app.includes("e.status === 403") && app.includes('openLogin'), 'expired login re-prompts');
  assert.ok(app.includes('st === 503'), 'store failure is shown, not hidden');
  assert.ok(app.includes("confirm('نحذفو المصدر"), 'removing a source asks first');
  assert.ok(!/x-vote-key[^;]{0,80}\/api\/sources/.test(app), 'sources never use the vote key');
});

test('login gate: not authed -> login button, no management calls', () => {
  const fn = app.slice(app.indexOf('async function openManage()'), app.indexOf('function renderManage'));
  assert.ok(fn.indexOf('S.meta.authed') > -1 && fn.indexOf('data-act="login"') > -1);
  assert.ok(fn.indexOf('data-act="login"') < fn.indexOf("api('/api/domains')"), 'gate comes before any fetch');
});

test('a11y: icon-only controls have aria-labels, edit inputs have labels, disabled edges, focus style', () => {
  assert.ok(/data-act="dm-up"[^>]*aria-label="طلّع/.test(app) && /data-act="dm-down"[^>]*aria-label="نزّل/.test(app));
  assert.ok(/data-act="dm-edit"[^>]*aria-label/.test(app) && /data-act="dm-sources"[^>]*aria-label/.test(app));
  assert.ok(/class="pill" data-act="src-act"[^>]*aria-label/.test(app));
  assert.ok(app.includes('for="dm-name"') && app.includes('id="dm-name"') && app.includes('for="dm-kw"'));
  assert.ok(app.includes("i === 0 ? 'disabled'") && app.includes('S.man.length - 1 ? \'disabled\''));
  assert.ok(css.includes('.pill:focus-visible') && css.includes('.mrow .pill,.mrow .btn{min-height:40px}'));
  assert.ok(css.includes('.pill.ib{min-width:44px}'));
});

test('RTL/consistency: reuses app classes, Arabic text, escapes user strings, no inline physical left/right', () => {
  const seg = app.slice(app.indexOf('// ---------- إدارة المجالات'), app.indexOf('async function openSmart'));
  assert.ok(seg.includes('class="mrow') && seg.includes('class="pill') && seg.includes('class="badge'));
  assert.ok(/إدارة المجالات/.test(seg) && /أرشفة/.test(seg) && /المصادر/.test(seg));
  assert.ok(!/margin-left|margin-right|text-align:\s*(left|right)|padding-left|padding-right/.test(seg), 'logical layout only');
  const mgmtCss = css.slice(css.indexOf('/* إدارة المجالات'));
  assert.ok(!/margin-left|margin-right|padding-left|padding-right|\bleft:|\bright:/.test(mgmtCss), 'css uses logical properties');
  // كل قيمة جاية من السيرفر داخل قالب لازم تعدّي على esc()
  for (const v of ['d.name', 'x.name', 'x.channelId', 'd.code']) assert.ok(!new RegExp('\\$\\{' + v.replace('.', '\\.') + '\\}').test(seg), v + ' is never interpolated raw');
  assert.ok(html.includes('dir="rtl"'));
});

test('closing the sheet after a change reloads the feeds; archived active filter resets', () => {
  assert.ok(/function closeSheet\(\)[^\n]*_domDirty/.test(app));
  assert.ok(app.includes("S.domain = 'all'") && app.includes('S._domDirty = true'));
});

test('mgmt and openSources guard e before reading e.status (network/abort errors fall through to a toast)', () => {
  const mgmt = app.slice(app.indexOf('async function mgmt('), app.indexOf('async function reloadMeta'));
  assert.ok(/const st = e && e.status/.test(mgmt), 'mgmt uses a guarded status');
  assert.ok(!/if \(e\.status ===/.test(mgmt), 'mgmt does not read e.status raw');
  const src = app.slice(app.indexOf('async function openSources'), app.indexOf('async function srcAct'));
  assert.ok(/e && e.status === 403/.test(src), 'openSources guards e before e.status');
});

test('display escapes names/keywords (XSS); title uses textContent; confirm uses the dataset name', () => {
  assert.ok(app.includes('const n = esc(d.name)') && app.includes("esc((S.manKw[d.code] || []).join(', '))"));
  assert.ok(app.includes('const n = esc(x.name)') && app.includes('const nm = esc(x.name)'));
  const open = app.slice(app.indexOf('function openSheet'), app.indexOf('function closeSheet'));
  assert.ok(open.includes("textContent = title") && open.includes('innerHTML = html'), 'sheet title is not HTML');
});

test('feed GETs send the stored vote key (private ?k= link must see bot TikTok items) and never the key for anonymous', () => {
  assert.ok(/const feedOpt = \(\) =>[^\n]*needKey\(\)[^\n]*storedKey\(\)[^\n]*'x-vote-key'/.test(app), 'feedOpt helper');
  const feedCalls = [...app.matchAll(/api\('\/api\/feed\?tab=(videos|news)'[^)]*\)/g)].map((m) => m[0]);
  assert.ok(feedCalls.length >= 4 && feedCalls.every((c) => c.includes('feedOpt()')), 'every /api/feed call uses feedOpt(): ' + feedCalls.join(' | '));
});

test('cold-start: loadFeeds retries transient feed failures, news failure is not fatal, gives up on persistent failure (owner 15:28 «ما جاش الفيد»)', async () => {
  const vm = require('vm');
  const src = app.slice(app.indexOf('const retryable ='), app.indexOf('\n}\n', app.indexOf('async function loadFeeds')) + 2);
  assert.ok(src.includes('async function loadFeeds') && src.includes('allSettled'), 'extracted loadFeeds');
  const run = async (plan) => {
    let call = 0; const toasts = [];
    const ctx = { S: { items: { videos: [], news: [] } }, feedOpt: () => ({}), toast: (t) => toasts.push(t), setTimeout: (f) => { f(); return 0; }, Date, Promise, Array, Error,
      $: () => ({ textContent: '', classList: { contains: () => true } }),
      api: async (p) => { const step = plan[Math.floor(call++ / 2)] || plan[plan.length - 1]; const r = p.includes('videos') ? step.v : step.n; if (r instanceof Error) throw r; return r; } };
    vm.createContext(ctx); vm.runInContext(src + '\nthis.loadFeeds = loadFeeds;', ctx);
    let err = null; try { await ctx.loadFeeds(Date.now(), 4); } catch (e) { err = e; }
    return { err, calls: call / 2, videos: ctx.S.items.videos.length, news: ctx.S.items.news.length, toasts };
  };
  const e502 = Object.assign(new Error('502'), { status: 502 }); const net = new TypeError('Failed to fetch'); const e403 = Object.assign(new Error('403'), { status: 403 });
  let r = await run([{ v: e502, n: net }, { v: net, n: net }, { v: [1, 2, 3], n: [9] }]);
  assert.strictEqual(r.err, null); assert.strictEqual(r.calls, 3); assert.strictEqual(r.videos, 3); assert.strictEqual(r.news, 1);
  r = await run([{ v: [1], n: e502 }]);
  assert.strictEqual(r.err, null, 'news failure alone does not block the feed'); assert.strictEqual(r.videos, 1); assert.strictEqual(r.calls, 1); assert.ok(r.toasts.length === 1);
  r = await run([{ v: e502, n: e502 }]);
  assert.ok(r.err && r.err.status === 502, 'persistent failure still surfaces the retry screen'); assert.strictEqual(r.calls, 4);
  r = await run([{ v: e403, n: e403 }]);
  assert.ok(r.err && r.err.status === 403); assert.strictEqual(r.calls, 1, 'no pointless retries on 4xx');
  assert.ok(/loadFeeds\(t0\)/.test(app), 'boot passes its start time so total wait stays bounded');
  // SW: offline/failed API request with no cached copy returns a real 503 JSON (not an undefined response = opaque network error)
  assert.ok(/caches\.match\(req\)\.then\(\(m\) => m \|\| new Response\([^)]*status: 503/.test(sw), 'SW 503 fallback');
});
