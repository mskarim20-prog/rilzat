// اختبارات فلتر السياسة/الرأي الديني (lib/rules.js): عينات عربية، دارجة، فرنسية، إنجليزية ومختلطة
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const rules = require('../lib/rules');
const C = rules.load(require('../config/blocklist.json'));
const hide = [
  'المينورسو خرجات… علاش الجزائر باغيا ترجعها؟ 😱🚨',
  'شكون غادي يخلص 22 مليار درهم لصناعة السلاح؟',
  'علاش جنرالات ليبيا جاو للمغرب بتعليمات ملكية؟',
  'السدود عامرة… علاش الملك أمر بصلاة الاستسقاء؟',
  'واش العيد الكبير غادي يتلغى مرة أخرى؟',
  "L'Algérie et le Maroc s'affrontent sur la paternité du zellige devant l'Unesco",
  'في أوجهورود، سيتم ترميم مجمع مباني الجامعة التي تم نقلها من خاركوف',
  'Hommage aux morts pour la France en Algérie à Moussan',
  'سؤال عن الشهرة عند الله.. السرحان يكشف تفاصيل مؤثرة عن إسلام كينغسلي كومان',
  'Polisario: what the UN vote means — شرح بالدارجة',
  'نتائج الانتخابات الرئاسية والبرلمان الجديد',
  'Élections législatives : le parti politique en tête',
  'Israel strikes Gaza again',
  'الحرب في أوكرانيا وتأثيرها',
];
const keep = [
  'صناعة مواد التغليف من قلب الصحراء الجزائرية',
  'بيان: رئيس اقتصادية قناة السويس يشهد توقيع عقد مشروع',
  'إندونيسيا.. رئيس الاتحاد في حوار إعلامي حول الصيرفة الإسلامية',
  'قانون المالية 2026 يرفع الرسوم الجمركية على الاستيراد',
  'Loi de finances 2026 et nouveau code des douanes',
  'Guerre commerciale au port de Sète : GNV et Algérie Ferries',
  'حرب الأسعار بين شركات التوصيل في الجزائر',
  'السياسة النقدية لبنك الجزائر ورفع سعر الفائدة',
  "Visa Chine : les Algériens exclus de l'exemption 2028",
  'عاجل: زلزال بقوة 6.8 يهز المكسيك.. الرئيسة تقطع مؤتمرها الصحفي',
  "Ajax SIM: un'aggiunta che semplifica ogni installazione",
  'ركود اقتصادي بفرنسا',
  'انتخاب مجلس الإدارة في الجمعية العامة للمساهمين',
  'Trade war USA China: what it means for Algerian importers — الاستيراد من الصين',
  'جنرال إلكتريك تفتح مصنع توربينات في الجزائر',
  'The war for talent in AI startups',
  'Hikvision vs Dahua: price war in CCTV 2026',
];
test('political / religion-opinion titles are hidden', () => {
  for (const t of hide) assert.ok(rules.politicalHit(t, C), 'should hide: ' + t);
});
test('business / economy titles are kept (no false positives)', () => {
  for (const t of keep) assert.strictEqual(rules.politicalHit(t, C), null, 'should keep: ' + t);
});
test('safe on bad input and bad config', () => {
  assert.strictEqual(rules.politicalHit(null, C), null);
  assert.strictEqual(rules.politicalHit('', C), null);
  assert.strictEqual(rules.politicalHit('x'.repeat(100000), C), null);
  assert.strictEqual(rules.politicalHit('المينورسو', null), null);
  const bad = rules.load({ politics: { regex: ['(unclosed'] } });
  assert.ok(rules.politicalHit('المينورسو', bad));
});
test('mostly-political channel is blocked, mixed channel is not', () => {
  const mk = (ch, titles) => titles.map((title) => ({ channelId: ch, channel: ch, title }));
  const items = [...mk('A', ['المينورسو', 'البوليساريو', 'الانتخابات', 'سعر الذهب']), ...mk('B', ['المينورسو', 'سعر الذهب', 'استيراد من الصين', 'التجارة الإلكترونية'])];
  const out = rules.politicalChannels(items, C);
  assert.ok(out.A); assert.ok(!out.B);
});
