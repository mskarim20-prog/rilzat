'use strict';
// ValueScore /100 بالقواعد (F-04) + انحدار: regex تاع EDU كان فيه بديل فارغ (inside||lesson) يطابق كلشي
const test = require('node:test'); const assert = require('node:assert');
const { features } = require('../lib/features');
const { valueScore, separation } = require('../lib/value');
const rank = require('../lib/rank');

test('features: no regex matches the empty string (edu not saturated)', () => {
  assert.strictEqual(features({ title: 'Get rich quick tonight' }).edu, 0);
  assert.strictEqual(features({ title: 'zzzz qqqq' }).practical + features({ title: 'zzzz qqqq' }).goals + features({ title: 'zzzz qqqq' }).hype, 0);
  assert.ok(features({ title: 'CCTV installation tutorial: step by step guide' }).edu > 0);
});

const SET = [
  ['How to price CCTV installation for small businesses: step by step guide', 1500, 'useful'],
  ['Importing from China to Algeria: customs, suppliers and margins explained', 2400, 'useful'],
  ['Case study: how a small factory built a production line', 1800, 'useful'],
  ['شرح خطوات استيراد كاميرات المراقبة من الصين وحساب التكلفة', 1200, 'useful'],
  ['Cash flow management for e-commerce sellers: a practical framework', 2000, 'useful'],
  ['Real estate analysis: rental yield breakdown and costs', 1600, 'useful'],
  ['دراسة حالة: مشروع تجارة إلكترونية من الصفر مع التسعير والتسويق', 1400, 'useful'],
  ['Hikvision NVR setup and installation tutorial', 900, 'useful'],
  ['Get rich quick 💰💰 #shorts #money #rich', 25, 'trivial'],
  ['You won\'t believe this SECRET millionaire trick!!', 40, 'trivial'],
  ['passive income $500 a day no work 🤑', 30, 'trivial'],
  ['ربح سريع بدون راس مال 🔥🔥', 20, 'trivial'],
  ['lambo luxury lifestyle #rich #motivation #shorts', 15, 'trivial'],
  ['INSANE shocking crazy story', 45, 'trivial'],
  ['#shorts #viral #fyp', 10, 'trivial'],
  ['مليونير في 30 يوم أسرار لن تصدق', 35, 'trivial'],
];

test('ValueScore separates useful from trivial (AUC ≥ 0.75) and every score has visible reasons', () => {
  const scored = SET.map(([title, duration, label]) => ({ label, ...valueScore({ title, duration, short: duration < 60 }) }));
  for (const s of scored) { assert.ok(s.score >= 0 && s.score <= 100); assert.ok(s.reasons.length > 0 && s.reasons.every((r) => typeof r.text === 'string' && r.text)); }
  const r = separation(scored);
  assert.ok(r.ok && r.passes, JSON.stringify(r)); assert.ok(r.accuracy >= 0.75, 'accuracy ' + r.accuracy);
  assert.deepStrictEqual(separation([{ label: 'useful', score: 1 }]).ok, false);
});

test('ValueScore is content-only: same with or without votes, labels and hype lower it', () => {
  const now = Date.now(); const it = { key: 'k1', title: 'Supplier negotiation guide for importers', duration: 1300, domain: 'biz', channelId: 'c', published: new Date(now - 864e5).toISOString() };
  const a = rank.rankItems([it], [], { now })[0].value;
  const b = rank.rankItems([it], [{ key: 'other', vote: 'dislike', reason: 'topic', ts: now - 1000, domain: 'biz', tokens: ['supplier'] }], { now })[0].value;
  assert.deepStrictEqual(a, b);
  assert.ok(valueScore({ ...it, labels: [{ cat: 'crypto', text: 'غير قانوني في الجزائر' }] }).score < a.score);
  assert.ok(valueScore({ ...it, title: it.title + ' get rich quick secret' }).score < a.score);
});

test('UI shows the value score and reasons in «ليش هذا؟» (v34: no value box on the card itself); eval script exists', () => {
  const fs = require('fs'); const path = require('path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(app.includes('قيمة المحتوى: <b>${+it.value.score}/100</b>'));
  assert.ok(!app.includes('class="vchip v-${esc(it.value.grade)}"'), 'v34: value chip moved off the card (fewer boxes)');
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'scripts', 'value-eval.js')));
});

test('valueScore defensive guard: undefined/garbage input never throws', () => {
  for (const x of [undefined, null, 5, 'x', [], {}]) { const r = valueScore(x); assert.ok(r.score >= 0 && r.score <= 100 && Array.isArray(r.reasons)); }
  assert.deepStrictEqual(valueScore(null), { score: 0, grade: 'low', reasons: [] });
  assert.ok(valueScore({ title: 'Supplier negotiation guide', duration: 1300 }, 'not-features').score > 0, 'bad f falls back to features()');
});

test('weekly report: content quality from ValueScore matches a hand count; unknown items not counted', () => {
  const R = require('../lib/report'); const NOW = Date.parse('2026-12-03T10:00:00Z'); const D = 864e5;
  const VAL = { a: 80, b: 40, c: 90, d: 20 };
  const votes = [{ key: 'a', vote: 'like', ts: NOW - D }, { key: 'c', vote: 'like', ts: NOW - D }, { key: 'd', vote: 'dislike', reason: 'shallow', ts: NOW - D }, { key: 'gone', vote: 'like', ts: NOW - D }, { key: 'b', vote: 'like', ts: NOW - 9 * D }];
  const sig = [{ key: 'a', type: 'watch', ms: 600000, ts: NOW - D }, { key: 'b', type: 'watch', ms: 1200000, ts: NOW - D }, { key: 'b', type: 'save', ts: NOW - D }, { key: 'gone', type: 'watch', ms: 999999, ts: NOW - D }];
  const r = R.weekly(votes, sig, { valueByKey: (k) => (k in VAL ? VAL[k] : null) }, NOW);
  assert.deepStrictEqual(r.quality.liked, { avg: Math.round((80 + 90 + 40) / 3), n: 3 }, 'likes a,c + save b; old like and unknown item excluded');
  assert.deepStrictEqual(r.quality.disliked, { avg: 20, n: 1 });
  assert.strictEqual(r.quality.highValueWatchPct, Math.round((600000 / 1800000) * 100), 'only known items, ≥70 counts as high');
  assert.strictEqual(R.weekly(votes, sig, {}, NOW).quality, null, 'no lookup ⇒ no quality section (nothing invented)');
});

test('best mode drops low-ValueScore items (anti-trivial), keeps curated; other modes unaffected', () => {
  const rank = require('../lib/rank');
  assert.strictEqual(rank.MODES.best.minValue, 45);
  const now = Date.parse('2026-12-03T10:00:00Z');
  const mk = (id, title, extra = {}) => ({ platform: 'youtube', id, key: 'youtube:' + id, title, channelId: 'c' + id, domain: 'biz', published: new Date(now - 864e5).toISOString(), duration: 1500, short: false, stats: {}, ...extra });
  const trivial = mk('t', 'WOW #a #b #c'), curated = mk('c', 'WOW #a #b #c (curated copy)', { curated: true });
  const lowOk = (r) => r.every((x) => x.curated || x.value.score >= 45);
  const ms = rank.MODES.best.minScore; rank.MODES.best.minScore = 0; // نعزلو أرضية القيمة وحدها
  let best; try { best = rank.rankItems([trivial, curated], [], { prefs: { mode: 'best', priority: {} }, now }); } finally { rank.MODES.best.minScore = ms; }
  assert.ok(!best.some((x) => x.key === 'youtube:t'), 'trivial dropped in best mode'); assert.ok(best.some((x) => x.key === 'youtube:c'), 'curated kept'); assert.ok(lowOk(best));
  const norm = rank.rankItems([trivial, curated], [], { prefs: { mode: 'none', priority: {} }, now });
  assert.ok(norm.some((x) => x.key === 'youtube:t'), 'normal mode keeps it');
});
