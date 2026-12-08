// RILZAT INTELLIGENCE ENGINE V2 — ترتيب شخصي بالكود (بلا LLM مدفوع)
// يتعلم من: التصويت + أسباب الرفض + الإشارات الضمنية (حفظ، إكمال، إعادة، تفويت، فكرة مشروع، المزيد)
// الترتيب: 30% اهتمام · 25% قيمة · 20% أهداف · 15% مصداقية · 10% حداثة/تميز − عقوبات
// الخلطة: 65% مطابق · 20% مرتبط · 10% اكتشاف · 5% تجربة، مع تنوع وبلا تكرار
'use strict';
const { autoWhy } = require('./why');
const { features, tokens, jaccard } = require('./features');
const { valueScore } = require('./value');
const { entities } = require('./entities');

const DOMAIN_AR = { fin: 'الاستثمار', re: 'العقارات', biz: 'بزنس', china: 'الصين', eng: 'الإنجليزية', ecom: 'التجارة الإلكترونية', ai: 'الذكاء الاصطناعي', trade: 'التداول الحلال', money: 'الأموال', cam: 'الكاميرات', ind: 'الصناعة' };
const CORE = new Set(Object.keys(DOMAIN_AR));
// أوزان المالك (نقاط) — قابلة للتعديل
const W = { idea: 30, more: 25, save: 20, like: 15, applicable: 12, share: 10, rewatch: 8, complete: 5, watch: 0, skip: -3, less: -10, dislike: -20, shallow: -25, unreliable: -40 };
const UNIT = 15; // نقاط «أعجبني» = وحدة
// ذاكرة على 4 مستويات: نصف العمر بالأيام، والوزن في الاهتمام
const HORIZONS = { day: { hl: 0.5, w: 0.2 }, week: { hl: 3, w: 0.3 }, month: { hl: 14, w: 0.25 }, long: { hl: 120, w: 0.25 } };
const RANK_W = { interest: 0.30, value: 0.25, goals: 0.20, cred: 0.15, fresh: 0.10 };
// أوزان قابلة للتعديل من المالك (prefs.weights): كل وزن بين 0 و1، ونعاودو نطبّعوهم لمجموع 1. قيمة غالطة ⇒ الافتراضي
function weightsOf(w) {
  if (!w || typeof w !== 'object') return RANK_W;
  const out = {}; let sum = 0;
  for (const k of Object.keys(RANK_W)) { const n = Number(w[k]); out[k] = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : RANK_W[k]; sum += out[k]; }
  if (!(sum > 0)) return RANK_W;
  for (const k of Object.keys(out)) out[k] /= sum;
  return out;
}
const MIX = { matched: 0.65, related: 0.20, discovery: 0.10, test: 0.05 };
// مجالات قريبة من بعضها (للمحتوى «المرتبط» و«الاكتشاف»)
const ADJ = { ind: ['china', 'biz', 'ecom', 'cam'], china: ['ind', 'ecom', 'biz'], ecom: ['biz', 'china', 'ai'], biz: ['fin', 'ecom', 'ind', 'money'], fin: ['money', 're', 'trade', 'biz'], money: ['fin', 'trade', 're'], trade: ['fin', 'money'], re: ['fin', 'money', 'biz'], cam: ['ai', 'biz', 'ind'], ai: ['biz', 'cam', 'ecom'], eng: ['biz', 'ai'] };
const MODES = {
  none: { label: 'عادي', boost: {} },
  opportunities: { label: 'اكتشاف الفرص الاستثمارية', boost: { biz: 0.6, fin: 0.5, china: 0.5, ind: 0.5, re: 0.3 }, words: /(opportunit|gap|niche|فرصه|فرصة|فجوه|فجوة|مشروع)/i },
  deep: { label: 'التعلم العميق', boost: {}, depth: 0.6 },
  industry: { label: 'المشاريع الصناعية', boost: { ind: 1, china: 0.5, biz: 0.2 } },
  china: { label: 'عين على الصين', boost: { china: 1, ind: 0.5, ecom: 0.3 } },
  management: { label: 'تطوير الإدارة', boost: { biz: 0.8 }, words: /(manag|leader|team|hiring|إداره|إدارة|قياده|قيادة|فريق|توظيف)/i },
  best: { label: 'أقوى محتوى فقط', boost: {}, depth: 0.4, minScore: 55, minValue: 45 },
  econ: { label: 'الأخبار الاقتصادية', boost: { fin: 0.6, money: 0.6 } },
  english: { label: 'الإنجليزية التجارية', boost: { eng: 1, biz: 0.3 } },
  ai: { label: 'الذكاء الاصطناعي والتكنولوجيا', boost: { ai: 1, cam: 0.3 } },
};
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const tanh = Math.tanh;
const chOf = (it) => it.channelId || it.account || it.source || '';
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

// يحوّل التصويت + الإشارات لأحداث موزونة
function events(votes = [], signals = []) {
  const ev = [];
  const tk = (x) => (x.title ? tokens(x.title) : x.tokens || []);
  votes = votes.map((v) => ({ ...v, tokens: tk(v) })); signals = signals.map((s) => ({ ...s, tokens: tk(s) }));
  for (const v of votes) {
    if (v && v.partial === true) continue; // تصويت على عنصر خرج من الكاش: ما فيهوش قناة/مجال/عنوان/شكل، يبقى مسجّل (ما يعاودش يبان) بصح ما يعلّمش الترتيب (كان يزيد ميل «طويل» وقناة undefined)
    if (v.vote === 'like') ev.push({ ...v, pts: W.like, type: 'like' });
    else if (v.vote === 'dislike') {
      const r = v.reason;
      const pts = r === 'shallow' ? W.shallow : r === 'unreliable' ? W.unreliable : W.dislike;
      ev.push({ ...v, pts, type: 'dislike', reason: r || null });
    }
  }
  for (const s of signals) {
    if (s.type === 'unsave') continue;
    let pts = W[s.type]; if (pts == null) continue;
    if (s.type === 'watch') pts = (s.pct || 0) >= 0.5 ? 2 : 0; // المشاهدة الطويلة وحدها ماهيش دليل إعجاب
    if (!pts) continue;
    ev.push({ ...s, pts, type: s.type });
  }
  return ev;
}

function emptyP() { return { channel: {}, domain: {}, token: {}, format: {} }; }
function profile(votes, signals, prefs = {}, now = Date.now()) {
  const ev = events(votes, signals);
  const H = {}; for (const h of Object.keys(HORIZONS)) H[h] = emptyP();
  const P = { H, chanLikes: {}, chanDislikes: {}, cred: {}, liked: [], disliked: [], dupTitles: [], shallow: 0, shallowN: 0, shallowDepthSum: 0, shallowFmt: {}, shallowTok: [], lengthAversion: {}, knownTokens: {}, topicNeg: {}, blocked: new Set(prefs.blocked || []), excluded: new Set(prefs.excludedTopics || []), counts: { like: 0, dislike: 0, complete: 0, skip: 0, save: 0, reasons: {} } };
  for (const e of ev) {
    const ageD = Math.max(0, (now - (e.ts || now)) / 864e5);
    const x = e.pts / UNIT;
    const toks = e.tokens || [];
    // فرق بين «ماعجبنيش هذا الفيديو» و«ماعجبنيش المجال»
    let dW = 1, cW = 1, tW = 1;
    if (e.type === 'dislike') {
      dW = (e.reason === 'topic' || e.reason === 'goals') ? 1 : 0.12;
      cW = e.reason === 'creator' ? 1.6 : e.reason === 'unreliable' ? 1.2 : (e.reason === 'shallow' || e.reason === 'known' || e.reason === 'long') ? 0.35 : 0.7;
      tW = e.reason === 'known' ? 0.5 : e.reason === 'shallow' ? 0.25 : e.reason === 'long' ? 0.1 : (e.reason === 'creator' || e.reason === 'unreliable') ? 0.2 : 0.6;
    }
    if (e.type === 'less') { dW = 0.4; cW = 0.6; tW = 0.8; }
    if (e.type === 'skip') { dW = 0.15; cW = 0.5; tW = 0.4; }
    for (const [h, { hl }] of Object.entries(HORIZONS)) {
      const d = Math.pow(0.5, ageD / hl); const s = x * d; const Q = H[h];
      const add = (o, k, v) => { if (k != null && k !== '') o[k] = (o[k] || 0) + v; };
      add(Q.channel, e.channel, s * cW); add(Q.domain, e.domain, s * dW); add(Q.format, (e.short ? 'short' : 'long'), s * 0.3);
      for (const t of toks) add(Q.token, t, (s * tW) / Math.sqrt(toks.length || 1));
    }
    const dm = Math.pow(0.5, ageD / 30);
    if (e.type === 'like' || e.type === 'save' || e.type === 'idea' || e.type === 'more' || e.type === 'applicable') { P.chanLikes[e.channel] = (P.chanLikes[e.channel] || 0) + 1; P.liked.push(e); }
    if (e.type === 'dislike') {
      P.chanDislikes[e.channel] = (P.chanDislikes[e.channel] || 0) + 1; P.disliked.push(e);
      P.counts.reasons[e.reason || 'none'] = (P.counts.reasons[e.reason || 'none'] || 0) + 1;
      if (e.reason === 'shallow') { P.shallow += dm; P.shallowN++; P.shallowDepthSum += dm * (typeof e.depth === 'number' ? e.depth : 0.5); P.shallowFmt[e.short ? 'short' : 'long'] = (P.shallowFmt[e.short ? 'short' : 'long'] || 0) + dm; P.shallowTok.push(e.tokens || []); }
      if (e.reason === 'unreliable') P.cred[e.channel] = (P.cred[e.channel] || 0) - 0.4 * dm;
      if (e.reason === 'creator') P.cred[e.channel] = (P.cred[e.channel] || 0) - 0.15 * dm;
      if (e.reason === 'long') P.lengthAversion[e.domain] = (P.lengthAversion[e.domain] || 0) + dm;
      if (e.reason === 'known') for (const t of toks) P.knownTokens[t] = (P.knownTokens[t] || 0) + dm;
      if (e.reason === 'dup') P.dupTitles.push(toks);
      if (e.reason === 'topic' || e.reason === 'goals') P.topicNeg[e.domain] = (P.topicNeg[e.domain] || 0) + dm;
      if (e.reason === 'block_account' && e.channel) P.blocked.add(e.channel);
    }
    if (e.type === 'like' || e.type === 'save') P.cred[e.channel] = (P.cred[e.channel] || 0) + 0.05 * dm;
    if (P.counts[e.type] != null) P.counts[e.type]++;
  }
  return P;
}

function interestOf(it, f, P, prefs) {
  const ch = chOf(it); let tot = 0; const parts = {};
  for (const [h, { w }] of Object.entries(HORIZONS)) {
    const Q = P.H[h];
    const tokS = f.tokens.reduce((s, t) => s + (Q.token[t] || 0), 0) / Math.sqrt(f.tokens.length || 1);
    const raw = 1.0 * (Q.channel[ch] || 0) + 0.7 * (Q.domain[it.domain] || 0) + 0.8 * tokS + 0.2 * (Q.format[f.short ? 'short' : 'long'] || 0);
    parts[h] = raw; tot += w * tanh(raw / 2);
  }
  // أهداف استراتيجية: المجالات الأساسية ما تتنساش بسبب اهتمام مؤقت
  let base = CORE.has(it.domain) ? 0.55 : 0.5;
  if (it.domain && it.domain.startsWith('u_')) base = 0.55;
  let sim = 0, simT = '';
  for (const v of P.liked) { const j = jaccard(f.tokens, v.tokens || []); if (j > sim) { sim = j; simT = v.title || ''; } }
  let I = base + 0.45 * tot + 0.25 * Math.min(1, sim * 2.5);
  const floor = CORE.has(it.domain) && !(P.topicNeg[it.domain] >= 1.5) && !((prefs.priority || {})[it.domain] < 0) ? 0.3 : 0;
  return { I: clamp(Math.max(I, floor)), parts, sim, simT };
}

// v31: الشاشة الأولى ما تكونش إعلان شركة. تعزيز: سطر «علاش يفيدك» حقيقي + عنوان عربي؛ تخفيض: قناة شركة/ماركة بعنوان غير عربي. حتمي (بلا عشوائية).
const AR_RE = /[\u0600-\u06FF]/g;
const arabicish = (t) => { const s = String(t || ''); const letters = (s.match(/\p{L}/gu) || []).length; return letters > 0 && (s.match(AR_RE) || []).length / letters >= 0.3; };
// علامات قنوات الشركات/الماركات (تطابق على اسم القناة؛ بلا \b باش تمسك «HikvisionMENA» و«Dahua-Tech» وبالعربية). توسيع: متغير بيئة RILZAT_CORP_CHANNELS (كلمات بفاصلة) أو حقل corp:true في العنصر.
const BRAND_BASE = ['hikvision', 'hik-connect', 'dahua', 'imou', 'ezviz', 'uniview', 'hanwha', 'wisenet', 'axis communications', 'ajax systems', 'reolink', 'lorex', 'swann', 'annke', 'milesight', 'vivotek', 'tiandy', 'foscam', 'tp-link', 'tapo', 'هيكفيجن', 'هيك فيجن', 'داهوا', 'إيزفيز', 'ايزفيز'];
const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function brandRe() { const extra = String(process.env.RILZAT_CORP_CHANNELS || '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 3).slice(0, 50); return new RegExp(BRAND_BASE.concat(extra).map((x) => '(?<![\\p{L}])' + escRe(x) + (x.length <= 5 ? '(?![\\p{L}])' : '')).join('|'), 'iu'); }
const BRAND_CH = brandRe();
function isCorp(it) { if (it && it.corp === true) return !arabicish(it.title); const ch = String(it.channel || it.account || ''); if (/\b(corporate|official channel)\b/i.test(ch)) return true; return BRAND_CH.test(ch) && !arabicish(it.title); }
const DARIJA = /(كيفاش|كيف راك|واش |علاش|بزاف|بصح|تاع |ديال|برك|ماشي|شحال|دركا|ضرك|نحب|نقدر|راني|راهو|خدمة؟ ?|وين |كاين|ماكاين|هكا)/;
const darijaish = (t) => DARIJA.test(String(t || '') + ' ');
const normTitle = (t) => String(t || '').toLowerCase().replace(/[\s\p{P}]+/gu, ' ').trim();
function rankItems(items, votes = [], opts = {}) {
  const now = opts.now || Date.now(); const prefs = opts.prefs || {}; const signals = opts.signals || [];
  const P = profile(votes, signals, prefs, now);
  const mode = MODES[prefs.mode] || MODES.none;
  const voted = Object.fromEntries(votes.map((v) => [v.key, v.vote]));
  const completed = new Set(signals.filter((s) => s.type === 'complete' || s.type === 'rewatch').map((s) => s.key));
  const shallowA = clamp(P.shallow / 3); // 0..1: قداش رفضت محتوى سطحي
  const listed = opts.listedChannels || new Set();
  const paused = new Set(opts.pausedDomains || []);
  const trust = opts.trust || {}; // درجات ثقة المالك في المصادر: high/low
  const RW = weightsOf(prefs.weights);
  const newDoms = new Set(opts.newDomains || []); // مجال مضاف جديد (أقل من 7 أيام): يوصل للصفحة الرئيسية
  const scored = [];
  for (const it of items) {
    const ch = chOf(it);
    if (voted[it.key] === 'dislike') continue;
    if (ch && P.blocked.has(ch)) continue; // حساب محظور
    if (paused.has(it.domain)) continue;
    const f = it._f || features(it);
    if (P.excluded.size && f.tokens.some((t) => P.excluded.has(t))) continue;
    const { I, sim, simT } = interestOf(it, f, P, prefs);
    // القيمة المعرفية والاقتصادية (مستقلة عن عدد المشاهدات)
    const depthW = 0.4 + 0.35 * shallowA + (mode.depth || 0) * 0.3;
    const V = clamp(depthW * f.depth + 0.25 * f.practical + (it.curated || it.why ? 0.2 : 0) + 0.15 * f.edu + 0.1 * (1 - f.hype) - 0.15 * f.hype);
    // الأهداف: كلمات الأهداف + أولوية المجال + الوضع
    const pr = (prefs.priority || {})[it.domain] || 0;
    const isNewDom = newDoms.has(it.domain);
    const G = clamp((isNewDom ? 0.3 : 0) + 0.35 + 0.4 * f.goals + 0.15 * pr + (mode.boost[it.domain] || 0) * 0.35 + (mode.words && mode.words.test(it.title || '') ? 0.2 : 0) + (CORE.has(it.domain) ? 0.05 : 0));
    // المصداقية
    const lik = P.chanLikes[ch] || 0, dis = P.chanDislikes[ch] || 0;
    const C = clamp((listed.has(ch) || it.curated ? 0.7 : 0.55) + (trust[ch] === 'high' ? 0.25 : trust[ch] === 'low' ? -0.3 : 0) + (P.cred[ch] || 0) + 0.1 * tanh((lik - dis) / 2) - ((it.labels || []).length ? 0.25 : 0) - 0.25 * f.hype);
    // الحداثة والتميز
    const ageD = Math.max(0, (now - Date.parse(it.published || now)) / 864e5);
    const known = f.tokens.reduce((s, t) => s + (P.knownTokens[t] || 0), 0);
    const F = clamp(0.6 * Math.exp(-ageD / 14) + 0.4 * (1 - Math.min(1, known / 2)) - (completed.has(it.key) ? 0.4 : 0));
    let score = 100 * (RW.interest * I + RW.value * V + RW.goals * G + RW.cred * C + RW.fresh * F);
    const bonus = {}; if (it.why) bonus.why = 8; if (arabicish(it.title)) bonus.arabic = 6; if (darijaish(it.title)) bonus.darija = 4; const corp = isCorp(it); if (corp) bonus.corp = -10;
    score += Object.values(bonus).reduce((a, b) => a + b, 0);
    // عقوبات
    const pen = {};
    if (f.hype > 0) pen.hype = 10 * f.hype;
    if (shallowA > 0) { // رفضت محتوى سطحي: نعاقبو الأقل عمقا، ونفس الشكل، والمواضيع الشبيهة بلي رفضتهم
      let sp = 0;
      // عتبة نسبية: إذا الأشياء لي رفضتها عمقها 0.75 مثلا، نعاقبو كلشي ما يفوتش عمقو عتبة أعلى منها بشوية (مش 0.7 ثابتة)
      const refD = P.shallow > 0 ? P.shallowDepthSum / P.shallow : 0.5; const th = Math.max(0.7, Math.min(0.95, refD + 0.12));
      if (f.depth < th) sp += 60 * shallowA * (th - f.depth);
      const fmtShare = (P.shallowFmt[f.short ? 'short' : 'long'] || 0) / (P.shallow || 1); if (fmtShare > 0.6) sp += 4 * shallowA * fmtShare;
      const st = P.shallowTok.reduce((m, t) => Math.max(m, jaccard(f.tokens, t)), 0); if (st > 0.2) sp += 15 * st;
      if (sp > 0.05) pen.shallow = sp;
    }
    const dupS = P.dupTitles.reduce((m, t) => Math.max(m, jaccard(f.tokens, t)), 0); if (dupS > 0.25) pen.dup = 20 * dupS;
    const disS = P.disliked.filter((v) => v.reason !== 'shallow').reduce((m, v) => Math.max(m, jaccard(f.tokens, v.tokens || [])), 0); if (disS > 0.3) pen.similarDisliked = 25 * disS;
    if (completed.has(it.key)) pen.seen = 15;
    if (P.lengthAversion[it.domain] && (f.dur || 0) > 900) pen.long = 8 * Math.min(2, P.lengthAversion[it.domain]);
    if (dis >= 2 && dis > lik) pen.channel = 6 * (dis - lik);
    if (P.topicNeg[it.domain]) pen.topic = 8 * Math.min(2, P.topicNeg[it.domain]);
    if (voted[it.key] === 'like') pen.alreadyLiked = 6; // عجبك: يبقى بصح ماشي في الراس دايما
    const penalty = Object.values(pen).reduce((a, b) => a + b, 0);
    score -= penalty;
    if (mode.minScore && score < mode.minScore && !it.curated) continue;
    if (mode.minValue && !it.curated && valueScore(it, f).score < mode.minValue) continue; // مقاومة التافه (V5§13): في «أقوى محتوى» ما يدخلش محتوى قيمتو ضعيفة
    scored.push({ it, f, I, V, G, C, F, score, pen, bonus, corp, sim, simT, ch, lik, isNewDom, trusted: trust[ch] === 'high' });
  }
  scored.sort((a, b) => b.score - a.score);
  // نفس العنوان بالضبط (قناتين، ولا نشر مزدوج): نخلّيو الأحسن ترتيبا برك
  { const seenT = new Set(); for (let i = 0; i < scored.length; ) { const k = scored[i].it.kind + '|' + normTitle(scored[i].it.title); if (k.length > 8 && seenT.has(k)) scored.splice(i, 1); else { seenT.add(k); i++; } } }
  const ordered = coverage(mix(scored, P, prefs, now));
  return ordered.map((x, i) => {
    const wa = x.it.why ? null : autoWhy(x.it);
    const out = { ...x.it, ...(wa ? { whyAuto: wa } : {}), value: valueScore(x.it, x.f), entities: entities(x.it), score: +x.score.toFixed(2), bucket: x.bucket, reason: reasonOf(x, P, prefs), myVote: voted[x.it.key] || null,
      explain: { bonus: x.bonus, interest: +x.I.toFixed(2), value: +x.V.toFixed(2), goals: +x.G.toFixed(2), cred: +x.C.toFixed(2), fresh: +x.F.toFixed(2), penalties: Object.fromEntries(Object.entries(x.pen).map(([k, v]) => [k, +v.toFixed(1)])), depth: x.f.depth, hype: x.f.hype } };
    delete out._f; return out;
  });
}

// v32: توازن المجالات في أول 20: كل مجال عندو عناصر ما يبانش فيهم، نطلعو أحسن عنصر فيه (بشرط ما يكونش ضعيف بزاف ولا إعلان شركة ولا حساب تكرر قريب).
const COV_N = 20, COV_MAX = 4, COV_SLOTS = [5, 8, 11, 14];
function coverage(ordered) {
  if (ordered.length <= COV_N) return ordered;
  const arr = ordered.slice(); const head = () => arr.slice(0, COV_N);
  const floor = (arr[COV_N - 1].score || 0) - 12;
  const seen = new Set(head().map((x) => x.it.domain)); let added = 0;
  const doms = []; for (const x of arr.slice(COV_N)) if (x.it.kind !== 'news' && !seen.has(x.it.domain) && !doms.includes(x.it.domain)) doms.push(x.it.domain);
  for (const d of doms) {
    if (added >= COV_MAX) break;
    const i = arr.findIndex((x, j) => j >= COV_N && x.it.domain === d && x.it.kind !== 'news' && !x.corp && !(x.pen && x.pen.nearDuplicate) && (x.score || 0) >= floor);
    if (i < 0) continue;
    const pos = COV_SLOTS[added]; const cand = arr[i]; const near = arr.slice(Math.max(0, pos - 3), pos + 3).map((x) => x.ch);
    if (cand.ch && near.includes(cand.ch)) continue;
    arr.splice(i, 1); arr.splice(pos, 0, cand); added++;
  }
  return arr;
}

// الخلطة 65/20/10/5 + تنوع (ما يتعاودش نفس الحساب قريب) + بلا تكرار عناوين
function mix(scored, P, prefs, now) {
  if (!scored.length) return [];
  const topDomains = domainTop(P).slice(0, 3).map((d) => d[0]);
  const liked = new Set(Object.keys(P.chanLikes));
  const interacted = new Set([...Object.keys(P.chanLikes), ...Object.keys(P.chanDislikes)]);
  const sortedI = scored.map((s) => s.I).sort((a, b) => b - a); const iCut = sortedI[Math.floor(sortedI.length * 0.4)] || 0;
  for (const s of scored) {
    const d = s.it.domain; const adj = topDomains.some((t) => (ADJ[t] || []).includes(d));
    if (s.I >= iCut && (topDomains.includes(d) || liked.has(s.ch) || !topDomains.length)) s.bucket = 'matched';
    else if (adj || s.sim > 0.1) s.bucket = 'related';
    else if (!interacted.has(s.ch) && hash(s.it.key + Math.floor(now / 864e5)) < 0.25) s.bucket = 'test';
    else s.bucket = 'discovery';
    if (s.bucket === 'matched' && !topDomains.length) s.bucket = s.I >= iCut ? 'matched' : 'discovery';
  }
  const mixW = { ...MIX, ...(prefs.mix || {}) };
  const pools = { matched: [], related: [], discovery: [], test: [] };
  for (const s of scored) pools[s.bucket].push(s);
  // نرتب «التجربة» بشوية عشوائية ثابتة في اليوم
  pools.test.sort((a, b) => hash(a.it.key + 'd' + Math.floor(now / 864e5)) - hash(b.it.key + 'd' + Math.floor(now / 864e5)));
  // نمط 20 خانة حسب النسب
  const pattern = []; const quota = { matched: Math.round(20 * mixW.matched), related: Math.round(20 * mixW.related), discovery: Math.round(20 * mixW.discovery), test: Math.max(1, Math.round(20 * mixW.test)) };
  const acc = { matched: 0, related: 0, discovery: 0, test: 0 };
  for (let i = 0; i < 20; i++) { let best = 'matched', bv = -1; for (const k of Object.keys(quota)) { const want = quota[k] * (i + 1) / 20 - acc[k]; if (want > bv) { bv = want; best = k; } } acc[best]++; pattern.push(best); }
  const out = []; const used = new Set(); const pickedToks = [];
  const okDiv = (s, strict) => {
    if (used.has(s.it.key)) return false;
    const last = out.slice(-3).map((x) => x.ch); if (strict && s.ch && last.includes(s.ch)) return false;
    const win = out.slice(-20).filter((x) => x.ch === s.ch).length; if (strict && s.ch && win >= 3) return false;
    if (pickedToks.some((t) => jaccard(t, s.f.tokens) >= 0.6)) return false; // نفس المعلومة بعنوان آخر
    if (strict && s.corp && (out.length < 3 || out.slice(-20).filter((x) => x.corp).length >= 2)) return false; // إعلانات الشركات: ما تبدا بيها الشاشة الأولى، وأقصى 2 من 20
    // تنوع المجالات: ما نحبسوكش في مجال واحد (حتى المجال لي تحبو ما يفوتش 8 من 20)
    const capD = !topDomains.length ? 4 : topDomains[0] === s.it.domain ? 8 : 5;
    if (strict && out.slice(-20).filter((x) => x.it.domain === s.it.domain).length >= capD) return false;
    return true;
  };
  const take = (pool, strict) => { const i = pool.findIndex((s) => okDiv(s, strict)); if (i < 0) return null; return pool.splice(i, 1)[0]; };
  const total = scored.length; let p = 0; const dups = [];
  while (out.length + dups.length < total) {
    const want = pattern[p % 20]; p++;
    let s = take(pools[want], true) || take(pools.matched, true) || take(pools.related, true) || take(pools.discovery, true) || take(pools.test, true)
      || take(pools[want], false) || take(pools.matched, false) || take(pools.related, false) || take(pools.discovery, false) || take(pools.test, false);
    if (!s) { // الباقي: تكرارات قريبة، نحطوهم في الآخر
      for (const k of Object.keys(pools)) { dups.push(...pools[k].map((x) => ({ ...x, pen: { ...x.pen, nearDuplicate: 1 } }))); pools[k] = []; }
      break;
    }
    used.add(s.it.key); pickedToks.push(s.f.tokens); out.push(s);
  }
  return out.concat(dups);
}

function domainTop(P, h) {
  const agg = {};
  for (const [hn, { w }] of Object.entries(HORIZONS)) { if (h && hn !== h) continue; for (const [d, v] of Object.entries(P.H[hn].domain)) agg[d] = (agg[d] || 0) + (h ? v : w * v); }
  return Object.entries(agg).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]);
}

function reasonOf(x, P, prefs) {
  const it = x.it; const dn = DOMAIN_AR[it.domain] || it.domainName || it.domain || '';
  const mode = MODES[prefs.mode];
  if (x.isNewDom && !x.lik) return `من مجالك الجديد «${dn}»`;
  if (x.bucket === 'test') return `تجربة: نشوفو إذا يعجبك ${dn} من حساب جديد`;
  if (x.lik && (P.H.month.channel[x.ch] || 0) > 0.3) return `عجبك من قبل محتوى من ${it.channel || it.account || 'نفس الحساب'}`;
  if (x.trusted) return `مصدر وثّقتو أنت (${it.channel || it.account || dn})`;
  if (x.sim >= 0.15) return `قريب من «${(x.simT || '').slice(0, 45)}» لي عجبك`;
  if (mode && mode.boost && mode.boost[it.domain]) return `وضع «${mode.label}» مفعّل`;
  const wk = (P.H.week.domain[it.domain] || 0), lg = (P.H.long.domain[it.domain] || 0);
  if (wk > 0.4) return `مهتم بـ${dn} هذا الأسبوع`;
  if (lg > 0.6) return `${dn} من اهتماماتك الثابتة`;
  if ((prefs.priority || {})[it.domain] > 0) return `رفعت أولوية ${dn}`;
  if (x.bucket === 'related') return `مرتبط بالمجالات لي تحبها (${dn})`;
  if (x.bucket === 'discovery') return `اكتشاف: ${dn}، قيمة عالية ومرتبط بأهدافك`;
  if (it.curated) return 'مختار ومراجَع، فيه فايدة تطبقها';
  if (x.V >= 0.7) return `قيمة عالية: شرح عملي ومعمّق (${dn})`;
  if (x.f.goals >= 0.35) return `مرتبط بأهدافك التجارية (${dn})`;
  if (x.F >= 0.55) return `جديد من حساب تتبعو (${dn})`;
  return `من الحسابات لي تتبعهم (${dn})`;
}

// لوحة «ذكاء التوصيات»
function insights(votes = [], signals = [], prefs = {}, items = [], now = Date.now()) {
  const P = profile(votes, signals, prefs, now);
  const name = (d) => DOMAIN_AR[d] || (prefs.domainNames || {})[d] || d;
  const top = (h) => domainTop(P, h).slice(0, 5).map(([d, v]) => ({ domain: d, name: name(d), score: +v.toFixed(2) }));
  const chanName = {}; for (const it of items) chanName[chOf(it)] = it.channel || it.account || it.source;
  for (const v of votes) if (v.channel) chanName[v.channel] = chanName[v.channel] || v.channelName;
  const chans = Object.entries(P.H.month.channel).filter(([, v]) => v > 0.3).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c, v]) => ({ channel: c, name: chanName[c] || c, score: +v.toFixed(2) }));
  const negTok = Object.entries(P.H.month.token).filter(([, v]) => v < -0.4).sort((a, b) => a[1] - b[1]).slice(0, 10).map(([t]) => t);
  const since = now - 30 * 864e5;
  const lk = votes.filter((v) => v.vote === 'like' && v.ts >= since).length, dk = votes.filter((v) => v.vote === 'dislike' && v.ts >= since).length;
  const cm = signals.filter((s) => (s.type === 'complete' || s.type === 'rewatch') && s.ts >= since).length, sk = signals.filter((s) => s.type === 'skip' && s.ts >= since).length;
  return {
    topDomains: { day: top('day'), week: top('week'), month: top('month'), long: top('long'), combined: top() },
    favoriteChannels: chans,
    blocked: [...P.blocked].map((c) => ({ channel: c, name: chanName[c] || c })),
    excludedTopics: prefs.excludedTopics || [], negativeTopics: negTok,
    satisfaction: { likes: lk, dislikes: dk, rate: lk + dk ? +(lk / (lk + dk)).toFixed(2) : null, completes: cm, skips: sk, completionRate: cm + sk ? +(cm / (cm + sk)).toFixed(2) : null },
    reasons: P.counts.reasons, shallowAversion: +clamp(P.shallow / 3).toFixed(2),
    priority: prefs.priority || {}, mode: prefs.mode || 'none', modes: Object.fromEntries(Object.entries(MODES).map(([k, v]) => [k, v.label])),
    weights: { ranking: weightsOf(prefs.weights), rankingCustom: !!prefs.weights, rankingDefault: RANK_W, mix: { ...MIX, ...(prefs.mix || {}) }, points: W, horizonsHalfLifeDays: Object.fromEntries(Object.entries(HORIZONS).map(([k, v]) => [k, v.hl])) },
    totals: { votes: votes.length, signals: signals.length },
  };
}

module.exports = { darijaish, coverage, arabicish, isCorp, weightsOf, rankItems, insights, profile, tokens, jaccard, features, W, MODES, DOMAIN_AR, MIX, RANK_W };
