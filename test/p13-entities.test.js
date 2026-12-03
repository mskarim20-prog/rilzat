'use strict';
// F-24: وسوم الكيانات من النص برك (ما نخترعوش)، بلا إيجابيات كاذبة معروفة، وموصولة في الفيد والواجهة
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { entities } = require('../lib/entities');
const ks = (t, d) => entities({ title: t, description: d }).map((e) => e.k).sort();

test('entities: real mentions tagged (ar/en/fr), Arabic letter variants normalised', () => {
  assert.deepStrictEqual(ks('How I import CCTV cameras from China to Algeria'), ['algeria', 'cctv', 'china', 'import']);
  assert.deepStrictEqual(ks('استيراد كاميرات المراقبة من الصين'), ['cctv', 'china', 'import']);
  assert.deepStrictEqual(ks('ما تظهرش قدام الكاميرا'), [], 'a filming camera is not CCTV');
  assert.deepStrictEqual(ks('Rental LED Display'), [], 'equipment rental is not real estate');
  assert.deepStrictEqual(ks('شركة إنذار في الجزائر'), ['alarm', 'algeria']);
  assert.deepStrictEqual(ks('Installation panneaux', 'solar photovoltaic in Dubai'), ['solar', 'uae']);
});

test('entities: no tag without a real mention; known false positives blocked', () => {
  assert.deepStrictEqual(ks('Morning routine and motivation'), []);
  assert.deepStrictEqual(ks("j'ai un rêve"), [], "French j'ai is not AI");
  assert.deepStrictEqual(ks('Machine learning explained'), ['ai'], 'machine learning ≠ machinery');
  assert.deepStrictEqual(ks('اتعلم الأتمتة و6 أدوات'), [], 'Arabic substrings: الأتمتة/أدوات are not آلات');
  assert.deepStrictEqual(ks('How to Make Your First AI Video Ad'), ['ai', 'marketing'].filter((k) => k !== 'marketing'), 'uppercase AI');
  assert.deepStrictEqual(ks('ازاي تستخدم الـAI في شغلك'), ['ai']);
  assert.deepStrictEqual(ks('مصنع في تركيا والآلات'), ['machine', 'turkey']);
  assert.deepStrictEqual(ks('Chair design', 'what does it cost?'), [], 'bare cost not a pricing tag');
  assert.deepStrictEqual(entities(null), []); assert.deepStrictEqual(entities({}), []);
  assert.ok(entities({ title: 'china turkey uae usa saudi europe algeria cctv alarm solar' }).length <= 6, 'capped');
});

test('feed items carry entities; UI shows topics + related from the same feed only', () => {
  const rank = require('../lib/rank');
  const now = Date.now();
  const out = rank.rankItems([{ platform: 'youtube', id: 'a', key: 'youtube:a', title: 'Sourcing NVR from Shenzhen suppliers', channelId: 'c', domain: 'cam', published: new Date(now - 864e5).toISOString(), duration: 900, stats: {} }], [], { now });
  assert.deepStrictEqual(out[0].entities.map((e) => e.k).sort(), ['cctv', 'china', 'import']);
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  for (const t of ['function relatedOf(it', '[...S.items.videos, ...S.items.news]', 'مرتبط بهذا في الفيد', '${relatedHTML(it)}', 'data-act="jump"']) assert.ok(app.includes(t), t);
  assert.ok(!/relatedHTML[\s\S]{0,900}https?:\/\//.test(app.slice(app.indexOf('function relatedHTML'), app.indexOf('function relatedHTML') + 900)), 'no external links in related');
});

test('weekly report topic map (F-16 rules): counts match a hand count; unknown keys counted, never guessed', () => {
  const R = require('../lib/report'); const NOW = Date.parse('2026-12-03T10:00:00Z'); const D = 864e5;
  const items = { a: { key: 'a', title: 'Import CCTV from China' }, b: { key: 'b', title: 'Solar panels in Turkey' }, c: { key: 'c', title: 'English vocabulary' } };
  const votes = [
    { key: 'a', vote: 'like', ts: NOW - D }, { key: 'b', vote: 'dislike', ts: NOW - 2 * D },
    { key: 'gone', vote: 'like', ts: NOW - D, title: 'Pricing and margins for CCTV' }, // خرج من الكاش: نستعملو العنوان المسجل في التصويت
    { key: 'nowhere', vote: 'like', ts: NOW - D }, // لا كاش لا عنوان ⇒ unknown
    { key: 'a', vote: 'like', ts: NOW - 40 * D }, // خارج 30 يوم
  ];
  const sig = [{ key: 'a', type: 'save', ts: NOW - D }, { key: 'c', type: 'skip', ts: NOW - D }];
  const t = R.topics(votes, sig, NOW, (k) => items[k] || null, Object.values(items));
  const g = Object.fromEntries(t.list.map((x) => [x.k, x]));
  assert.strictEqual(g.cctv.engaged, 2, 'a (like+save counted once) + gone'); assert.strictEqual(g.china.engaged, 1); assert.strictEqual(g.import.engaged, 1);
  assert.strictEqual(g.pricing.engaged, 1); assert.strictEqual(g.solar.rejected, 1); assert.strictEqual(g.solar.engaged, 0);
  assert.strictEqual(g.english.engaged, 0, 'skip is not engagement'); assert.strictEqual(g.english.available, 1);
  assert.strictEqual(t.unknown, 1);
  assert.ok(t.untouched.includes('الإنجليزية') && t.untouched.includes('طاقة شمسية') && !t.untouched.includes('كاميرات مراقبة'));
  assert.strictEqual(R.weekly(votes, sig, {}, NOW).topics, null, 'no lookup ⇒ no section');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  assert.ok(app.includes('خريطة المواضيع (آخر') && app.includes('ما تفاعلتش معاها هاذ الشهر'));
});
