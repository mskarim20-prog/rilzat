'use strict';
// v32: سطر «من وصف الفيديو» بالقواعد، توازن المجالات في أول 20، تفضيل الدارجة، تنبيه بلا نت.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { autoWhy } = require('../lib/why'); const rank = require('../lib/rank');
const NOW = Date.parse('2026-12-04T12:00:00Z');

test('autoWhy takes the first useful sentence, skips promo/links/hashtags/profit promises', () => {
  assert.strictEqual(autoWhy({}), null); assert.strictEqual(autoWhy({ description: '' }), null);
  const w = autoWhy({ description: 'Subscribe to my channel and follow me on Instagram!\nhttps://bit.ly/x #ad\nThis video explains how to size the hard disk storage for a 16 camera CCTV system step by step. More info below.' });
  assert.ok(w && w.startsWith('This video explains how to size the hard disk'), w);
  assert.ok(!/bit\.ly|#/.test(w));
  assert.strictEqual(autoWhy({ description: 'Guaranteed profit with this trading robot, get rich quick every single day without effort.' }), null);
  assert.strictEqual(autoWhy({ description: 'اشترك في القناة وتابعنا على انستغرام للمزيد من الفيديوهات الجديدة كل يوم.' }), null);
  const ar = autoWhy({ description: 'شرح خطوة بخطوة كيفاش تحسب مساحة التخزين المناسبة لنظام مراقبة من 8 كاميرات.' });
  assert.ok(ar && ar.startsWith('شرح خطوة بخطوة'));
  const long = autoWhy({ description: 'word '.repeat(80) + '.' }, 100); assert.ok(long.length <= 101 && long.endsWith('…'));
  assert.strictEqual(autoWhy({ description: 'ALL CAPS SHOUTING TITLE LINE WITHOUT ANY REAL INFORMATION INSIDE' }), null);
});

const mk = (i, domain, title, extra = {}) => ({ key: 'k' + i, id: 'v' + i, kind: 'video', platform: 'youtube', domain, channel: 'C' + i, title, published: new Date(NOW - 864e5).toISOString(), ...extra });

test('rankItems adds whyAuto only when there is no curated why', () => {
  const items = [mk(1, 'cam', 'storage sizing guide one', { description: 'This video explains how to size the hard disk storage for a CCTV system properly.' }),
    mk(2, 'biz', 'pricing tactics two', { why: 'curated line', description: 'This video explains how to size the hard disk storage for a CCTV system properly.' })];
  const out = rank.rankItems(items, [], { now: NOW });
  const a = out.find((x) => x.key === 'k1'), b = out.find((x) => x.key === 'k2');
  assert.ok(a.whyAuto && !a.why); assert.ok(b.why && !b.whyAuto);
});

test('Darija titles get a small bonus; darijaish detects markers', () => {
  assert.ok(rank.darijaish('كيفاش تدير تجارة إلكترونية في الجزائر') && rank.darijaish('بزاف ناس ما يعرفوش') && !rank.darijaish('How to sell online'));
  const out = rank.rankItems([mk(1, 'biz', 'كيفاش تبدا بزنس صغير بزاف مربح'), mk(2, 'ai', 'شرح أدوات الذكاء الاصطناعي للمبتدئين مجانا')], [], { now: NOW });
  const d = out.find((x) => x.key === 'k1'); assert.strictEqual(d.explain.bonus.darija, 4);
});

test('coverage pulls missing domains into the first 20 without corp items or repeated channels', () => {
  const doms = ['fin', 'fin', 'fin', 'ai', 'ai', 'trade', 'trade', 'biz', 'biz', 'cam', 'cam', 'eng', 'eng', 'ecom', 'ecom'];
  const items = []; let n = 0;
  for (let r = 0; r < 3; r++) for (const d of doms) { n++; items.push(mk(n, d, `topic ${d} number ${n} alpha${n} beta${n * 7} gamma${n * 13}`, { channel: 'Ch' + n })); }
  // مجالات ضعيفة العدد: ما يبانوش بلا توازن
  items.push(mk(901, 'money', 'zakat basics money unique901 words901 here901', { channel: 'MoneyCh' }));
  items.push(mk(902, 're', 'real estate yields unique902 words902 here902', { channel: 'ReCh' }));
  const out = rank.rankItems(items, [], { now: NOW });
  const first = out.slice(0, 20).map((x) => x.domain);
  assert.ok(new Set(first).size >= 7, 'domains in first 20: ' + [...new Set(first)].join(','));
  const keys = out.map((x) => x.key); assert.strictEqual(new Set(keys).size, keys.length, 'no duplicates');
  assert.strictEqual(out.length, items.length, 'nothing dropped');
  assert.deepStrictEqual(rank.coverage([]), []);
});

test('v32 client: whyAuto line, offline/online toasts, version bumped everywhere', () => {
  const rd = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8'); const app = rd('app.js');
  assert.ok(app.includes('it.whyAuto') && app.includes('من وصف الفيديو:'));
  assert.ok(app.includes("addEventListener('offline'") && app.includes("addEventListener('online'"));
  assert.ok(app.includes("const APP_V = 'v32'") && app.includes('ريلزات v32') && /rilzat-v32/.test(rd('sw.js')) && rd('index.html').includes('app.js?v=32'));
  assert.ok(/\.usef\.auto/.test(rd('app.css')));
});
