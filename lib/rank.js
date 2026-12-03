// خوارزمية الترتيب: تتعلم من «عجبني / ماعجبنيش»
'use strict';
const STOP = new Set(('the a an and or of to in on for with your you is are how what why this that from into my our we it be at as by not no do does ' +
  'le la les de des du un une et ou en pour avec sur dans au aux est par plus ce cette qui que ' +
  'في من على إلى الى عن مع هذا هذه كيف علاش واش ما لا و أو او ف ب ل ال اللي لي هل كل بين قبل بعد عند حتى انت أنت تاع تاعك').split(/\s+/));
const DOMAIN_AR = { fin: 'الاستثمار', re: 'العقارات', biz: 'بزنس', china: 'الصين', eng: 'الإنجليزية', ecom: 'التجارة الإلكترونية', ai: 'الذكاء الاصطناعي', trade: 'التداول الحلال', money: 'الأموال', cam: 'الكاميرات', ind: 'الصناعة' };
const HALF_LIFE_DAYS = 14;      // التصويت الجديد يوزن أكثر
const BLOCK_DISLIKES = 3;       // 3 «ماعجبنيش» على نفس الحساب = يتحبس
const SIMILAR_HIDE = 0.34;      // تشابه العنوان مع حاجة ماعجبتكش => تتخبى
const EXPLORE_EVERY = 5;        // كل 5 عناصر، واحد للتجربة

function tokens(t) {
  return [...new Set((t || '').toLowerCase().normalize('NFKC').replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا')
    .split(/[^\p{L}\p{N}]+/u).map((w) => w.replace(/^ال(?=\S{3,})/, '')).filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w)))];
}
function jaccard(a, b) { if (!a.length || !b.length) return 0; const B = new Set(b); let i = 0; for (const x of a) if (B.has(x)) i++; return i / (a.length + b.length - i); }
const tanh = Math.tanh;

function profile(votes, now) {
  const P = { channel: {}, domain: {}, token: {}, format: {}, chanLikes: {}, chanDislikes: {}, liked: [], disliked: [] };
  for (const v of votes) {
    const w = Math.pow(0.5, (now - v.ts) / 864e5 / HALF_LIFE_DAYS);
    const s = v.vote === 'like' ? w : -1.5 * w;
    const add = (o, k, x) => { if (k != null) o[k] = (o[k] || 0) + x; };
    add(P.channel, v.channel, s); add(P.domain, v.domain, s); add(P.format, v.kind + (v.short ? ':short' : ':long'), s);
    for (const t of v.tokens || []) add(P.token, t, s / Math.sqrt((v.tokens || []).length || 1));
    if (v.vote === 'like') { add(P.chanLikes, v.channel, 1); P.liked.push(v); } else { add(P.chanDislikes, v.channel, 1); P.disliked.push(v); }
  }
  return P;
}

function rankItems(items, votes, { now = Date.now() } = {}) {
  const P = profile(votes, now);
  const voted = Object.fromEntries(votes.map((v) => [v.key, v.vote]));
  const hasVotes = votes.length > 0;
  const out = [];
  for (const it of items) {
    const ch = it.channelId || it.account || it.source;
    const tk = tokens(it.title);
    if (voted[it.key] === 'dislike') continue;
    const dis = P.chanDislikes[ch] || 0, lik = P.chanLikes[ch] || 0;
    if (dis >= BLOCK_DISLIKES && dis > lik) continue; // حساب محبوس
    const simDis = P.disliked.reduce((m, v) => Math.max(m, jaccard(tk, v.tokens || [])), 0);
    if (simDis >= SIMILAR_HIDE) continue; // فكرة كيف حاجة ماعجبتكش
    let simLike = 0, simLikeTitle = '';
    for (const v of P.liked) { const j = jaccard(tk, v.tokens || []); if (j > simLike) { simLike = j; simLikeTitle = v.title; } }
    const ageH = Math.max(0, (now - Date.parse(it.published || now)) / 36e5);
    const f = {
      curated: it.curated ? 1.0 : 0,
      fresh: 1.5 * Math.exp(-ageH / 48),
      channel: 1.4 * tanh(P.channel[ch] || 0),
      domain: 0.9 * tanh(P.domain[it.domain] || 0),
      topic: 1.0 * tanh(tk.reduce((s, t) => s + (P.token[t] || 0), 0) / Math.sqrt(tk.length || 1)) + 1.2 * simLike,
      format: 0.3 * tanh(P.format[(it.kind || 'video') + (it.short ? ':short' : ':long')] || 0),
      pop: it.stats && it.stats.views ? 0.25 * Math.min(1, Math.log10(it.stats.views + 1) / 6) : 0,
      penalty: -0.6 * simDis - 0.5 * tanh(dis),
    };
    const score = Object.values(f).reduce((a, b) => a + b, 0);
    // السبب: أكبر عامل
    let reason;
    if (voted[it.key] === 'like') reason = 'عجبك هذا';
    else if (f.channel > 0.35 && lik) reason = 'لأنك عجبك فيديو من نفس الحساب';
    else if (simLike >= 0.15) reason = `قريب من حاجة عجبتك: «${simLikeTitle.slice(0, 50)}»`;
    else if (f.domain > 0.35) reason = `لأنك تحب مجال ${DOMAIN_AR[it.domain] || ''}`;
    else if (it.curated) reason = 'مختار ومراجع، فيه فايدة تطبقها';
    else if (f.fresh > 1.0) reason = 'جديد من حساب تتبعو';
    else reason = 'من الحسابات لي تتبعهم';
    const unexplored = hasVotes && !P.channel[ch] && !P.domain[it.domain];
    out.push({ ...it, score: +score.toFixed(3), reason, myVote: voted[it.key] || null, _unexplored: unexplored });
  }
  out.sort((a, b) => b.score - a.score);
  if (!hasVotes) return out.map(({ _unexplored, ...x }) => x);
  // تجربة: كل 5 عناصر نحطو واحد من حساب/مجال ما صوتتش عليه، باش ما تبقاش تعاود نفس الشي
  const explore = out.filter((x) => x._unexplored);
  const main = out.filter((x) => !x._unexplored);
  const res = [];
  while (main.length || explore.length) {
    for (let i = 0; i < EXPLORE_EVERY - 1 && main.length; i++) res.push(main.shift());
    if (explore.length) { const e = explore.shift(); e.reason = 'تجربة: حاجة جديدة باش نعرفو ذوقك'; res.push(e); }
    if (!main.length) while (explore.length) res.push(explore.shift());
  }
  return res.map(({ _unexplored, ...x }) => x);
}
module.exports = { rankItems, tokens, jaccard };
