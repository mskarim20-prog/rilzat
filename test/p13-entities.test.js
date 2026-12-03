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
