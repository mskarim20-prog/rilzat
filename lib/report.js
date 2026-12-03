// التقرير الأسبوعي (SPEC F-11): أرقام محسوبة بالكود من الأفعال المسجلة برك (بلا LLM، بلا تقدير)،
// + «وظائف ما تستافدش منها» + اقتراحات مرتبة حسب القيمة ثم التكلفة. ما يبدّل والو (قراءة برك).
'use strict';
const DAY = 864e5, WEEK = 7 * DAY;
const SIG_TYPES = ['watch', 'skip', 'complete', 'rewatch', 'save', 'share', 'idea', 'more', 'applicable', 'less'];
const REASONS = ['topic', 'shallow', 'known', 'creator', 'long', 'unreliable', 'dup', 'goals', 'block_account'];
const REASON_AR = { topic: 'الموضوع ما يهمنيش', shallow: 'المعلومات سطحية', known: 'نعرفها من قبل', creator: 'صاحب المحتوى ماهوش مفيد', long: 'طويل بلا فايدة', unreliable: 'معلومات ماهيش موثوقة', dup: 'محتوى مكرر', goals: 'ما يناسبش أهدافي', block_account: 'حظر الحساب' };
const inWin = (x, a, b) => x && typeof x.ts === 'number' && x.ts >= a && x.ts < b;

function counts(votes, signals, a, b) {
  const V = (votes || []).filter((v) => inWin(v, a, b)); const S = (signals || []).filter((s) => inWin(s, a, b));
  const c = { likes: 0, dislikes: 0, reasons: {}, signals: Object.fromEntries(SIG_TYPES.map((t) => [t, 0])), watchMinutes: 0, domains: {}, channels: {}, activeDays: 0, actions: V.length + S.length };
  const days = new Set();
  for (const v of V) {
    if (v.vote === 'like') c.likes++; else if (v.vote === 'dislike') { c.dislikes++; if (REASONS.includes(v.reason)) c.reasons[v.reason] = (c.reasons[v.reason] || 0) + 1; }
    days.add(Math.floor(v.ts / DAY));
    if (v.domain) { const d = (c.domains[v.domain] = c.domains[v.domain] || { like: 0, dislike: 0, useful: 0, watched: 0 }); d[v.vote === 'like' ? 'like' : 'dislike']++; }
  }
  let ms = 0;
  for (const s of S) {
    if (c.signals[s.type] != null) c.signals[s.type]++;
    days.add(Math.floor(s.ts / DAY));
    if (['watch', 'complete', 'rewatch', 'skip'].includes(s.type)) ms += Math.max(0, Math.min(36e5, +s.ms || 0));
    if (s.domain) { const d = (c.domains[s.domain] = c.domains[s.domain] || { like: 0, dislike: 0, useful: 0, watched: 0 }); if (['idea', 'applicable', 'save'].includes(s.type)) d.useful++; if (['watch', 'complete', 'rewatch'].includes(s.type)) d.watched++; }
    if (s.channel && ['idea', 'applicable', 'save', 'complete'].includes(s.type)) c.channels[s.channel] = c.channels[s.channel] || { name: s.channelName || s.channel, useful: 0 }, c.channels[s.channel].useful++;
  }
  c.watchMinutes = Math.round(ms / 6e4);
  c.activeDays = days.size;
  c.useful = c.signals.idea + c.signals.applicable + c.signals.save;
  c.completionRate = c.signals.watch + c.signals.complete + c.signals.skip > 0 ? +(c.signals.complete / (c.signals.watch + c.signals.complete + c.signals.skip)).toFixed(2) : null;
  return c;
}
const delta = (a, b) => (b === 0 ? (a === 0 ? 0 : null) : Math.round(((a - b) / b) * 100));

// state: { social:{items}, prefs, domains (udomains), backups:{list} } — للوظائف الغير مستعملة
function unused(cur, state) {
  const p = (state && state.prefs) || {}; const out = [];
  if (!cur.signals.save) out.push({ id: 'save', name: 'الحفظ', hint: 'ما حفظت حتى فيديو هاذ الأسبوع' });
  if (!cur.signals.idea && !cur.signals.applicable) out.push({ id: 'idea', name: '«فكرة» و«قابل للتطبيق»', hint: 'هاذو أقوى إشارات للترتيب، ما استعملتهمش' });
  if (!cur.dislikes) out.push({ id: 'dislike', name: 'الرفض بسبب', hint: 'الرفض مع السبب يعلّم التطبيق واش ما يعجبكش' });
  if (!(state && state.social && (state.social.items || []).length)) out.push({ id: 'social', name: 'روابط المنصات', hint: 'ما زدت حتى رابط TikTok/Instagram/Facebook' });
  if (!p.weights) out.push({ id: 'weights', name: 'أوزان الترتيب', hint: 'الأوزان افتراضية' });
  if (!(p.mode && p.mode !== 'none')) out.push({ id: 'mode', name: 'الوضعيات', hint: 'ما استعملت حتى وضعية' });
  if (!(state && state.backups && (state.backups.list || []).length)) out.push({ id: 'backup', name: 'النسخ الاحتياطية', hint: 'ما كاش نسخة احتياطية' });
  return out;
}
// اقتراحات بقواعد ثابتة: value 1..3، cost بالدولار (كلها 0$ = كود/إعداد) ولا «يحتاج موافقة»
function suggestions(cur, prev, state, votes, signals) {
  const S = [];
  const total = cur.likes + cur.dislikes;
  if (total && cur.dislikes / total >= 0.4) S.push({ value: 3, cost: 0, text: `${Math.round((cur.dislikes / total) * 100)}% من تقييماتك رفض: راجع المجالات والمصادر وكتّم لي ما يفيدوش` });
  const topR = Object.entries(cur.reasons).sort((a, b) => b[1] - a[1])[0];
  if (topR && topR[1] >= 3) S.push({ value: 3, cost: 0, text: `أكثر سبب رفض: «${REASON_AR[topR[0]]}» (${topR[1]} مرات). ${topR[0] === 'shallow' ? 'زيد وزن «العمق» في أوزان الترتيب' : topR[0] === 'creator' || topR[0] === 'unreliable' ? 'علّم المصادر «ضعيف الثقة» ولا كتّمهم' : 'استعمل «نقّص هاذ الموضوع»'}` });
  if (cur.completionRate != null && cur.completionRate < 0.2 && cur.signals.watch + cur.signals.skip >= 10) S.push({ value: 2, cost: 0, text: `نسبة الإكمال ${Math.round(cur.completionRate * 100)}%: جرّب وضعية «عميق» ولا نقّص الفيديوهات الطويلة` });
  const weak = Object.entries(cur.domains).filter(([, d]) => d.dislike >= 3 && d.useful === 0).map(([k]) => k);
  if (weak.length) S.push({ value: 2, cost: 0, text: `مجالات بلا فايدة هاذ الأسبوع: ${weak.map((k) => ((state && state.domainNames) || {})[k] || k).join('، ')} — نقّص أولويتها`, domains: weak });
  if (prev.actions && cur.actions < prev.actions / 2) S.push({ value: 1, cost: 0, text: 'نشاطك نقص للنص مقارنة بالأسبوع لي فات' });
  const q = state && typeof state.valueByKey === 'function' ? quality(votes || [], signals || [], (state.now || Date.now()) - WEEK, state.now || Date.now(), state.valueByKey) : null;
  if (q && q.highValueWatchPct != null && q.highValueWatchPct < 30 && cur.watchMinutes >= 30) S.push({ value: 2, cost: 0, text: `غير ${q.highValueWatchPct}% من وقت المشاهدة كان على محتوى قيمتو عالية (≥70): جرّب وضعية «عميق»` });
  if (!cur.actions) S.push({ value: 1, cost: 0, text: 'ما كاش أفعال مسجلة هاذ الأسبوع؛ التقرير يتعبّا كي تقيّم وتحفظ' });
  S.push({ value: 2, cost: null, needsApproval: true, text: '«كيفاش نستفاد؟» (تلخيص الفيديو) يحتاج مفتاح Gemini وموافقتك على السقف' });
  return S.sort((a, b) => b.value - a.value || (a.cost == null) - (b.cost == null) || (a.cost || 0) - (b.cost || 0));
}

// جودة ما تتفرج فيه (ValueScore): متوسط قيمة لي عجبوك/حفظتهم مقابل لي رفضتهم، ونسبة وقت المشاهدة على محتوى عالي القيمة
function quality(votes, signals, a, b, valueByKey) {
  if (typeof valueByKey !== 'function') return null;
  const avg = (arr) => { const v = arr.map((k) => valueByKey(k)).filter((x) => typeof x === 'number'); return v.length ? { avg: Math.round(v.reduce((s, x) => s + x, 0) / v.length), n: v.length } : null; };
  const V = (votes || []).filter((v) => inWin(v, a, b)), S = (signals || []).filter((s) => inWin(s, a, b));
  const liked = avg(V.filter((v) => v.vote === 'like').map((v) => v.key).concat(S.filter((s) => ['save', 'idea', 'applicable'].includes(s.type)).map((s) => s.key)));
  const disliked = avg(V.filter((v) => v.vote === 'dislike').map((v) => v.key));
  let hi = 0, all = 0;
  for (const s of S) if (['watch', 'complete', 'rewatch', 'skip'].includes(s.type)) { const v = valueByKey(s.key); if (typeof v !== 'number') continue; const ms = Math.max(0, Math.min(36e5, +s.ms || 0)); all += ms; if (v >= 70) hi += ms; }
  return { liked, disliked, highValueWatchPct: all > 0 ? Math.round((hi / all) * 100) : null };
}
// خريطة المواضيع (SPEC F-16، جزء القواعد): لكل موضوع، قداش تفاعلت معاه فعلا في 30 يوم وقداش كاين منو في الفيد درك.
// الموضوع يتعرف من نص العنصر برك (lib/entities). ما نحكموش «لازمك هاد المهارة» — نوريو الأرقام برك.
const { entities: ENT, DICT: ENT_DICT } = require('./entities');
const ENGAGE = ['save', 'idea', 'applicable', 'complete', 'rewatch'];
function topics(votes, signals, now, itemByKey, feedItems) {
  if (typeof itemByKey !== 'function') return null;
  const a = now - 30 * DAY; const titleOf = {};
  for (const v of votes || []) if (v && v.key && typeof v.title === 'string') titleOf[v.key] = v.title;
  const entsOf = (k) => { const it = itemByKey(k); if (it) return it.entities || ENT(it); return titleOf[k] ? ENT({ title: titleOf[k] }) : null; };
  const T = Object.fromEntries(ENT_DICT.map(([type, k, label]) => [k, { k, type, label, engaged: 0, rejected: 0, available: 0 }]));
  const seen = new Set(); let unknown = 0;
  const hit = (k, f) => { const e = entsOf(k); if (!e) { unknown++; return; } for (const x of e) if (T[x.k]) f(T[x.k]); };
  for (const v of votes || []) if (inWin(v, a, now + 1)) { if (v.vote === 'like' && !seen.has('e' + v.key)) { seen.add('e' + v.key); hit(v.key, (t) => t.engaged++); } else if (v.vote === 'dislike') hit(v.key, (t) => t.rejected++); }
  for (const x of signals || []) if (inWin(x, a, now + 1) && ENGAGE.includes(x.type) && !seen.has('e' + x.key)) { seen.add('e' + x.key); hit(x.key, (t) => t.engaged++); }
  for (const it of feedItems || []) for (const e of it.entities || ENT(it)) if (T[e.k]) T[e.k].available++;
  const list = Object.values(T).filter((t) => t.engaged || t.rejected || t.available).sort((x, y) => y.engaged - x.engaged || y.available - x.available);
  return { days: 30, list, untouched: list.filter((t) => !t.engaged && t.available > 0).map((t) => t.label), unknown };
}
function weekly(votes, signals, state = {}, now = Date.now()) {
  const dn = (state && state.domainNames) || {};
  const end = now, start = now - WEEK, pstart = start - WEEK;
  const cur = counts(votes, signals, start, end), prev = counts(votes, signals, pstart, start);
  const topDomains = Object.entries(cur.domains).map(([k, d]) => ({ domain: k, name: dn[k] || k, ...d })).sort((a, b) => b.useful - a.useful || b.like - a.like).slice(0, 5);
  const topChannels = Object.entries(cur.channels).map(([k, c]) => ({ channel: k, ...c })).sort((a, b) => b.useful - a.useful).slice(0, 5);
  return {
    from: new Date(start).toISOString(), to: new Date(end).toISOString(),
    week: cur, previous: { likes: prev.likes, dislikes: prev.dislikes, useful: prev.useful, watchMinutes: prev.watchMinutes, actions: prev.actions, activeDays: prev.activeDays },
    change: { likes: delta(cur.likes, prev.likes), useful: delta(cur.useful, prev.useful), watchMinutes: delta(cur.watchMinutes, prev.watchMinutes), actions: delta(cur.actions, prev.actions) },
    quality: quality(votes, signals, start, end, state.valueByKey),
    topics: topics(votes, signals, now, state.itemByKey, state.feedItems),
    topDomains, topChannels, unused: unused(cur, state), suggestions: suggestions(cur, prev, { ...state, now }, votes, signals),
    note: 'كل رقم محسوب من أفعالك المسجلة (تصويتات وإشارات) في آخر 7 أيام. «الوقت الموفّر» والأرباح ما تتقاسش، ما نعرضوهمش. التقرير قراءة برك وما يبدّل والو.',
  };
}
module.exports = { weekly, topics, counts, SIG_TYPES, REASON_AR };
