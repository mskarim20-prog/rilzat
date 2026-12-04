// قواعد إخفاء المحتوى: سياسة، رأي ديني، واستثناءات الاقتصاد/الأعمال
'use strict';

function norm(s) {
  return (s || '').toLowerCase().normalize('NFKC')
    .replace(/[\u064B-\u0652\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[ـ_]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// حروف جر ولام التعريف الملتصقة في بداية الكلمة (لصناعة، والحرب، فالانتخابات…)
const AR_PREFIX = '(?:و|ف|ب|ك|ل|ال|لل|وال|فال|بال|كال|ولل|ول|فل)?';
function wordRe(phrase) {
  const w = norm(phrase);
  if (!w) return null;
  const parts = w.split(' ');
  const body = [AR_PREFIX + esc(parts[0]), ...parts.slice(1).map(esc)].join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'u');
}
function compileList(arr) { return (arr || []).map((p) => ({ raw: p, re: wordRe(p) })).filter((x) => x.re); }

const DEFAULT = {
  politics: [
    // نزاعات إقليمية
    'المينورسو', 'minurso',
    'الصحراء الغربية', 'الصحراء المغربية', 'western sahara', 'sahara occidental',
    'البوليساريو', 'polisario', 'جبهة البوليساريو',
    'تطبيع', 'التطبيع', 'normalisation avec israel', 'normalization with israel',
    'اسرائيل', 'israel', 'israël', 'israeli', 'israelien', 'israelienne', 'israélien', 'israélienne',
    'غزة', 'gaza', 'حماس', 'hamas',
    'حزب الله', 'hezbollah', 'hizbullah',
    'الضفة الغربية', 'west bank', 'cisjordanie',
    'المسجد الاقصى', 'الاقصى', 'al aqsa', 'al-aqsa',
    'النكبة', 'انتفاضة', 'intifada',
    'الكيان الصهيوني', 'الصهيوني', 'الصهيونية', 'zionist', 'zionism', 'sioniste', 'sionisme',
    'نتنياهو', 'نتانياهو', 'netanyahu',
    'القضية الفلسطينية',
    // سلاح وحرب
    'صناعة السلاح', 'صناعة الاسلحة', 'تجارة السلاح', 'شراء السلاح', 'بيع السلاح',
    'arms industry', 'arms manufacturing', "industrie de l'armement", "industrie d'armement",
    'الحرب على', 'حرب غزة', 'etat de guerre', 'état de guerre', 'declaration of war',
    'اوكرانيا', 'ukraine', 'ukrainien', 'ukrainian', 'ukrainienne',
    'خاركوف', 'kharkiv', 'kharkov',
    'زيلينسكي', 'zelensky', 'zelenskiy',
    'دونباس', 'donbas', 'donbass',
    'القرم', 'crimea', 'crimée',
    'حرب التحرير', 'ancien combattant', 'morts pour la france', 'porte-drapeau',
    'النزاع الجزائري المغربي', 'غلق الحدود', 'معبر الكركرات', 'الكركرات',
    // مؤسسات سياسية (عبارات كاملة، ماشي كلمات عامة)
    'رئيس الجمهورية', 'رئيس الحكومة', 'رئيس الوزراء', 'رئيس الدولة', 'الوزير الاول',
    'president de la republique', 'président de la république', 'president of the republic',
    'prime minister', 'premier ministre',
    'انتخابات', 'الانتخابات', 'الرئاسيات', 'التشريعيات', 'الاقتراع',
    'election', 'elections', 'élection', 'élections', 'legislatives', 'législatives',
    'presidentielle', 'présidentielle', 'présidentielles',
    'حزب سياسي', 'الحزب الحاكم', 'parti politique',
    'البرلمان', 'parlement', 'مجلس النواب', 'مجلس الشيوخ', 'assemblee nationale', 'assemblée nationale',
    'جنرالات', 'تعليمات ملكية', 'الملك امر', 'قائد الاركان',
    'الجيش الوطني الشعبي', 'القوات المسلحة',
    'انقلاب', "coup d'etat", "coup d'état",
    'استفتاء', 'referendum', 'référendum',
    'عقوبات سياسية', 'sanctions politiques',
    'سياسة خارجية', 'politique etrangere', 'politique étrangère',
    'ازمة سياسية', 'أزمة سياسية', 'crise politique', 'debat politique', 'débat politique',
    'عمل سياسي', 'احتلال', 'occupation militaire', 'تقرير المصير',
    'اليمين المتطرف', 'extreme droite', 'extrême droite', 'extreme right',
    'candidature algerienne', 'candidature algérienne',
    // v33: قادة ودبلوماسية ومؤسسات (أسماء قادة الدول، ماشي المدراء)
    'ماكرون', 'macron', 'تبون', 'tebboune', 'بوتين', 'putin', 'الرئيس السيسي', 'عبد الفتاح السيسي', 'abdel fattah el sisi', 'محمد السادس', 'mohammed vi',
    'دبلوماسية', 'دبلوماسي', 'دبلوماسيه', 'diplomatie', 'diplomatique', 'diplomacy',
    'وزير الخارجية', 'وزارة الخارجية', 'ministre des affaires etrangeres', 'ministre des affaires étrangères', 'foreign minister', 'foreign ministry',
    'وزير الدفاع', 'ministre de la defense', 'ministre de la défense', 'defense minister', 'defence minister',
    'الشؤون الدينية', 'affaires religieuses',
    'مجلس الوزراء', 'conseil des ministres',
    'الهيئات الدستورية', 'المحكمة الدستورية', 'conseil constitutionnel', 'constitutional court',
    'العلاقات الدبلوماسية', 'relations diplomatiques', 'العلاقات الجزائرية الفرنسية', 'العلاقات الجزائرية المغربية', 'relations franco-algeriennes', 'relations franco-algériennes',
    // عسكرة وذاكرة استعمارية
    'مناورات عسكرية', 'exercices militaires', 'military exercises', 'military drills', 'joint exercises', 'حاملة طائرات', 'حاملة المروحيات', 'حاملة مروحيات', 'porte-helicopteres', 'porte-hélicoptères',
    '17 octobre 1961', '8 mai 1945', 'الاستعمار', 'الاحتلال الفرنسي', 'colonisation', 'coloniale', 'colonial rule',
  ],
  politicsRegex: [
    // حرب / guerre / war ككلمة مستقلة (الاستثناءات تحت)
    '(?<![\\p{L}\\p{N}])(?:و|ف|ب|ك|ل|ال|لل|وال)?حرب(?![\\p{L}\\p{N}])',
    '(?<![\\p{L}\\p{N}])guerre(?![\\p{L}\\p{N}])',
    '(?<![\\p{L}\\p{N}])wars?(?![\\p{L}\\p{N}])',
    // جنرال ما عدا جنرال موتورز
    '(?<![\\p{L}\\p{N}])جنرال(?!\\s*(موتور|الكتريك|اليكتريك))',
    '(?<![\\p{L}\\p{N}])generals?(?![\\p{L}\\p{N}])',
    // v33: الزليج + اليونسكو (النزاع على التراث بين الجزائر والمغرب) بأي ترتيب
    '(?<![\\p{L}\\p{N}])(?:zellige|zellij|(?:و|ف|ب|ك|ل|ال|لل|وال|بال|فال|كال)?الزليج).{0,90}(?:unesco|يونسكو|اليونسكو)',
    '(?:unesco|يونسكو|اليونسكو).{0,90}(?<![\\p{L}\\p{N}])(?:zellige|zellij|(?:و|ف|ب|ك|ل|ال|لل|وال|بال|فال|كال)?الزليج)',
    // ترامب/بايدن كشخصيات سياسية، ماشي «Trump tariffs» كخبر تجارة
    '(?<!(?:tariffs?|tarifs?|droits de douane|الرسوم الجمركيه).{0,40})(?<![\\p{L}\\p{N}])(?:trump|ترامب|biden|بايدن)(?![\\p{L}\\p{N}])(?!.{0,40}(?:tariffs?|tarifs?|droits de douane|الرسوم الجمركيه))',
    // السيسي كعنوان خبر (اسم عائلة وحدو ما يتحجبش): فعل خبري بعدو/قبلو، أو sisi مع فعل
    '(?<![\\p{L}\\p{N}])(?:ال)?سيسي\\s+(?:يلتقي|يستقبل|يصدر|يوجه|يفتتح|يامر|يتسلم|يوقع|يبحث|يتلقي|يوكد|يشدد|يعلن|يتراس|يصدق|يلتقي|يقرر|يطالب|يحذر)(?![\\p{L}\\p{N}])',
    '(?:قال|وجه|امر|اكد|شدد|اعلن|استقبل|التقي|اصدر|افتتح|تراس)\\s+(?:ال)?سيسي(?![\\p{L}\\p{N}])',
    '(?<![\\p{L}\\p{N}])sisi\\s+(?:meets|says|orders|inaugurates|receives|signs|announces|warns|urges|calls)(?![\\p{L}\\p{N}])',
    // عسكري/militaire/military (ما عدا military-grade)
    '(?<![\\p{L}\\p{N}])(?:و|ف|ب|ك|ل|ال|لل|وال)?عسكري(?:ه|ا|ون)?(?![\\p{L}\\p{N}])',
    '(?<![\\p{L}\\p{N}])(?:militaires?|military)(?![\\p{L}\\p{N}])',
    // الجزائر-المغرب كصراع (مش مجرد ذكر البلدين)
    'الجزائر.{0,60}المغرب.{0,60}(يونسكو|unesco|النزاع|يواجه|الحدود|يونيسكو)',
    '(algerie|algérie).{0,60}maroc.{0,60}(s affront|unesco|candidature|conflit)',
    'maroc.{0,60}(algerie|algérie).{0,60}(s affront|unesco|candidature|contrer)',
  ],
  religion: [
    'صلاة الاستسقاء', 'الاستسقاء',
    'الغاء عيد الاضحى', 'إلغاء عيد الاضحى', 'الغاء العيد الكبير', 'العيد الكبير غادي يتلغى',
    'تكفير', 'الردة', 'اهانة الاسلام', 'إهانة الاسلام',
    'اعتنق الاسلام', 'اعلن اسلامه', 'أعلن اسلامه', 'دخل في الاسلام', 'دخل الاسلام',
    'conversion a l islam', "conversion à l'islam", 'converted to islam',
    'خطبة سياسية', 'فتوى سياسية', 'فتوى بقتل', 'الجهاد', 'jihad',
  ],
  religionRegex: [
    'تفاصيل.{0,30}اسلام\\s+\\p{L}',
    'اسلام\\s+(كينغسلي|كومان|اللاعب|النجم)',
  ],
  allow: [
    'قانون المالية', 'قانون الماليه التكميلي', 'loi de finances', 'finance law',
    'الجمارك', 'الديوانة', 'douane', 'douanes', 'droits de douane', 'customs duty',
    'customs regulation', 'customs rules', 'code des douanes', 'الرسوم الجمركية',
    'السياسة النقدية', 'politique monetaire', 'politique monétaire', 'monetary policy',
    'السياسة المالية', 'politique budgetaire', 'politique budgétaire', 'fiscal policy', 'politique fiscale',
    'السياسة الصناعية', 'politique industrielle', 'industrial policy',
    'سياسة الاستثمار', 'politique d investissement', "politique d'investissement", 'investment policy',
    'سياسة الاسعار', 'سياسة الدعم',
    'حرب الاسعار', 'price war', 'guerre des prix',
    'حرب تجارية', 'trade war', 'guerre commerciale', 'commercial war',
    'حرب العملات', 'currency war', 'guerre des monnaies', 'star wars', 'war for talent', 'talent war', 'console war', 'war room',
    'رئيس الشركة', 'رئيس مجلس الادارة', 'الرئيس التنفيذي', 'الرئيسة التنفيذية',
    'رئيس اقتصادية', 'رئيس الاتحاد', 'رئيس الغرفة', 'رئيس المنظمة', 'رئيس الجمعية',
    'انتخاب مجلس الادارة', 'الجمعية العامة', 'assemblee generale', 'assemblée générale',
    'shareholder vote', 'corporate governance', 'gouvernement d entreprise', "gouvernement d'entreprise",
    'الصحراء الجزائرية', 'من قلب الصحراء', 'الجنوب الكبير', 'sahara algerien', 'sahara algérien',
    'colonisation of mars', 'mars colonisation', 'colonisation de mars', 'space colonisation', 'space colonization', 'macron sports', 'macron store', 'macron shop',
    'military grade', 'grade militaire', 'military spec', 'policy rate', 'trade policy', 'privacy policy', 'refund policy', 'return policy', 'pricing policy', 'سياسة الخصوصيه', 'سياسه الخصوصيه', 'سياسة التسعير', 'سياسة الاسترجاع',
    'الحكومة الالكترونية', 'e government', 'e-government', 'e-gouvernement',
  ],
  channel: { minItems: 3, minRatio: 0.5, minHits: 3 },
};

function load(blocklist) {
  const p = (blocklist && blocklist.politics) || {};
  const r = (blocklist && blocklist.religion_opinion) || {};
  const phrasesPol = compileList([...(DEFAULT.politics), ...(p.phrases || [])]);
  const phrasesRel = compileList([...(DEFAULT.religion), ...(r.phrases || [])]);
  const allow = compileList([...(DEFAULT.allow), ...(p.allowPhrases || []), ...(r.allowPhrases || [])]);
  const extraRe = (list, flags) => (list || []).map((s) => {
    try { return { raw: s, re: new RegExp(s, flags || 'iu') }; } catch (e) { console.error('[rules] bad regex skipped:', String(s).slice(0, 60), e.message); return null; }
  }).filter(Boolean);
  const rePol = [...extraRe(DEFAULT.politicsRegex), ...extraRe(p.regex)];
  const reRel = [...extraRe(DEFAULT.religionRegex), ...extraRe(r.regex)];
  const channel = { ...DEFAULT.channel, ...((blocklist && blocklist.channelPolitics) || {}) };
  return { phrasesPol, phrasesRel, allow, rePol, reRel, channel };
}

function firstHit(n, lists) {
  for (const { raw, re } of lists) if (re && re.test(n)) return raw;
  return null;
}
function stripAllow(n, allow) {
  let s = n;
  for (const { re } of allow) s = s.replace(re, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

// نتيجة politicalHit دالة صافية لـ(النص، القواعد المجمّعة) ⇒ نحفظوها (حد أقصى) باش الفيد الدافئ ما يعاودش regex على نفس العناوين في كل طلب.
// المفتاح الأول هو كائن القواعد نفسو (WeakMap): كي تتبدل القواعد (blocklist) الكاش القديم يتنحى وحدو.
const HIT_CACHE = new WeakMap(); const HIT_MAX = 6000;
function politicalHit(text, compiled) {
  if (!compiled) return null;
  const t = String(text || '').slice(0, 4000); let m = HIT_CACHE.get(compiled); if (!m) { m = new Map(); HIT_CACHE.set(compiled, m); }
  if (m.has(t)) return m.get(t);
  const r = politicalHitRaw(t, compiled);
  if (m.size >= HIT_MAX) m.clear();
  m.set(t, r); return r;
}
function politicalHitRaw(text, compiled) {
  const n = norm(String(text || '').slice(0, 4000));
  if (!n) return null;
  const rest = stripAllow(n, compiled.allow);
  const pol = firstHit(rest, compiled.phrasesPol) || firstHit(rest, compiled.rePol);
  if (pol) return { cat: 'politics', hit: pol };
  const rel = firstHit(rest, compiled.phrasesRel) || firstHit(rest, compiled.reRel);
  if (rel) return { cat: 'religion_opinion', hit: rel };
  return null;
}

function politicalChannels(items, compiled) {
  const minItems = +compiled.channel.minItems || 3;
  const minRatio = +compiled.channel.minRatio || 0.5;
  const minHits = +compiled.channel.minHits || 3;
  const by = {};
  for (const it of items || []) {
    const id = it.channelId || it.account;
    if (!id || it.kind === 'news') continue;
    const rec = (by[id] = by[id] || { channelId: id, name: it.channel || it.account || id, total: 0, hits: 0, examples: [] });
    rec.total++;
    const h = politicalHit(`${it.title || ''} ${it.description || ''}`, compiled);
    if (h) { rec.hits++; if (rec.examples.length < 5) rec.examples.push({ title: it.title, cat: h.cat, hit: h.hit }); }
  }
  const out = {};
  for (const [id, s] of Object.entries(by)) {
    const ratio = s.total ? s.hits / s.total : 0;
    if (s.total >= minItems && s.hits >= minHits && ratio >= minRatio) out[id] = { ...s, ratio: +ratio.toFixed(3), blocked: true };
  }
  return out;
}

// ---------- قاعدة الحلال: ما نروّجوش لوسطاء الرافعة/CFD/الفوركس (v31.1) ----------
// 1) قائمة حجب يدوية بمعرّفات فيديو (سبب مكتوب). 2) أي فيديو وصفو فيه رابط تسجيل/إحالة لوسيط معروف: يتخبّى.
// الفحص على الروابط (المضيف) فقط، ماشي على الكلمات، باش ما نخبّيوش شرح تعليمي يذكر الاسم. الوصف موجود في البيانات: بلا حتى طلب شبكة.
const BLOCKED_VIDEO_IDS = {
  r61Ud52GFVI: 'الوصف فيه رابط تسجيل لوسيط CFD (XTB)، والرافعة محرّمة عندنا',
};
const BROKER_LABELS = new Set(['xtb', 'etoro', 'exness', 'icmarkets', 'plus500', 'binance', 'avatrade', 'fxpro', 'pepperstone', 'roboforex', 'hfm', 'octafx', 'olymptrade', 'iqoption', 'quotex', 'pocketoption', 'bybit']);
function brokerLink(text) {
  const urls = String(text || '').match(/https?:\/\/[^\s<>"')\]]+/gi) || [];
  for (const u of urls) {
    let host; try { host = new URL(u).hostname.toLowerCase(); } catch { continue; }
    const parts = host.split('.'); if (parts.length < 2) continue;
    if (host === 'xm.com' || host.endsWith('.xm.com')) return 'xm.com';
    const hit = parts.slice(0, -1).find((l) => BROKER_LABELS.has(l)); if (hit) return hit;
  }
  return null;
}
// يرجّع { hide: reason, hit } أو null
function halalBlock(it) {
  if (!it) return null;
  if (it.platform === 'youtube' && Object.prototype.hasOwnProperty.call(BLOCKED_VIDEO_IDS, it.id)) return { hide: 'blocklist', hit: it.id };
  const b = brokerLink(it.description); if (b) return { hide: 'broker_link', hit: b };
  return null;
}

module.exports = { norm, load, politicalHit, politicalChannels, DEFAULT, _politicalHitRaw: politicalHitRaw, BLOCKED_VIDEO_IDS, brokerLink, halalBlock };
