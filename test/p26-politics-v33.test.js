'use strict';
// v33: تشديد فلتر السياسة (فيديوهات + أخبار) بعناوين حقيقية من الكاش، مع فحص أن الاقتصاد/الأعمال ما يتخبّاش.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const rules = require('../lib/rules');
const bl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'blocklist.json'), 'utf8'));
const C = rules.load(bl);
const hit = (t) => rules.politicalHit(t, C);

test('real political titles that used to pass are now hidden (videos + news, ar/darija/fr/en)', () => {
  const must = [
    'الجزائر بغات تاخد الزليج المغربي… شنو وقع فاليونسكو؟ 😱🚨',
    'بوفدش تثمن اعتراف اليونسكو بالزلّيج الجزائري',
    'Bataille du zellige à l’UNESCO',
    'France–Algérie : Macron rouvre la porte à l’échange avec les commémorations du 17 octobre 1961',
    'حاملة المروحيات الفرنسية «ميسترال» ترسو بالدار البيضاء تمهيدا لمناورات عسكرية مشتركة',
    'Une consécration pour la diplomatie culturelle',
    'Le recteur de Djamaâ El-Djazaïr rencontre à Kuala Lumpur le ministre malaisien des Affaires religieuses',
    'الجزائر تتولى رئاسة مؤتمر الهيئات الدستورية الإسلامية',
    'المركز الإعلامي لمجلس الوزراء: مصر تتقدم',
    'ماكرون: لا تستغنوا عن الشباب',
    'Trump says he will sign the executive order',
    'Military exercises near the border',
    'وزير الخارجية يستقبل نظيره',
  ];
  for (const t of must) assert.ok(hit(t), 'should hide: ' + t);
});

test('titles hidden before stay hidden', () => {
  for (const t of ['المينورسو خرجات… علاش الجزائر باغيا ترجعها؟', '🚨😱 البوليساريو داخل القصر الرئاسي الموريتاني… لماذا الآن؟', 'الانتخابات فإسبانيا: اليمين ربح', "Election victory for Spain's Conservatives"]) assert.ok(hit(t), t);
});

test('false-positive check: business/economy/tech titles are kept', () => {
  const keep = [
    'Trump tariffs hit imports from China', 'Is the policy rate going to change? Fed monetary policy', 'Trade policy and import quotas 2027',
    'military-grade encryption camera', 'Dahua military grade IP67 camera', 'Our return policy and privacy policy',
    'trade war and price war explained', 'Guerre commerciale au port de Sète : GNV, Corsica Ferries et Algérie Ferries s’affrontent',
    'فرنسا دخلات فالركود الاقتصادي… شنو واقع؟', 'آخر بنك فرنسي خرج من المغرب… شنو وقع فـ30 نونبر؟', 'الدهب ببلاش والناس بتبيع؟ سعر الذهب اليوم',
    'برامج الاستيراد 2027.. فتح المنصة الرقمية اليوم', 'وزارة التجارة تفتح منصة إيداع برامج الاستيراد لعام 2027',
    'Importations en Algérie : ouverture de la plateforme PPI 2027', 'Régularisation fiscale à 8 % en Algérie',
    'الجزائر تعتزم إصدار صكوك سيادية بـ2,91 مليار دولار لتمويل جزء من عجز ميزانية 2027', 'Finance islamique: Nouvelle émission de sukuk souverains',
    'Hikvision follows Dahua in exit from US surveillance camera market', 'الكنيسة القبطية الأرثوذكسية والجامعة الأمريكية يفتتحان مركز تعلم اللغة الإنجليزية',
    'CEO of the company announced results', 'سياسة التسعير تاع المنتجات', 'كيفاش تدير تجارة الكترونية في الجزائر',
  ];
  for (const t of keep) assert.ok(!hit(t), 'should keep: ' + t + ' ' + JSON.stringify(hit(t)));
});

test('zellige alone (craft) is not political, only with UNESCO dispute framing', () => {
  assert.ok(!hit('شرح صناعة الزليج التقليدي في فاس'));
  assert.ok(!hit('Zellige tiles for your riad: price per m2'));
});

test('issue #41: leader names — hide political uses, keep surnames/brands/space colonisation (more cases)', () => {
  for (const t of ['Putin meets Erdogan in Moscow', 'ماكرون يستقبل وفدا', 'تبون يستقبل سفير', 'الرئيس السيسي يفتتح', 'Abdel Fattah el-Sisi speech']) assert.ok(hit(t), 'hide: ' + t);
  for (const t of ['محمد السيسي مدرب المبيعات: كيف تبيع أكثر', 'Macron Sports football kit review for your shop', 'Colonisation of Mars: what engineers must solve', 'Space colonization and the AI economy', 'Trump tariffs and Shopify sellers: what changes', 'Military-grade ruggedized tablet review', 'كيفاش تفاوض مع المورد الصيني؟']) assert.ok(!hit(t), 'keep: ' + t + ' ' + JSON.stringify(hit(t)));
});

test('issue #42: bare «السيسي» headlines with a news verb are still hidden, surnames are not', () => {
  for (const t of ['السيسي يلتقي وفدا من رجال الأعمال', 'السيسي يوجه الحكومة بتخفيض الأسعار', 'قال السيسي إن الاقتصاد', 'Sisi meets business leaders', 'أمر السيسي بافتتاح المشروع']) assert.ok(hit(t), 'hide: ' + t);
  for (const t of ['محمد السيسي مدرب المبيعات: كيف تبيع أكثر', 'السيسي للتجارة الإلكترونية: عرض الأسعار', 'Sisi Fashion store: new collection', 'كيفاش تستقبل الزبون في المحل']) assert.ok(!hit(t), 'keep: ' + t + ' ' + JSON.stringify(hit(t)));
});
