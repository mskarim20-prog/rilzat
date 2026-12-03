/* مكافحة تضييع الوقت (SPEC F-06): إذا تفرّجت 3 فيديوهات متتالية متشابهين (نفس الحساب، أو عناوين متقاربة، أو نفس المجال بقيمة ضعيفة) نقترح مرة وحدة نبدّلو. */
(function (root) {
  'use strict';
  const STOP = new Set('the a an and or of to in on for with your you is are how what why this that from in de la le les des et en pour في من على الى إلى عن مع هذا هذه كيف واش ما لا'.split(' '));
  const toks = (t) => [...new Set(String(t || '').toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w)))];
  const jac = (a, b) => { if (!a.length || !b.length) return 0; const B = new Set(b); let i = 0; for (const x of a) if (B.has(x)) i++; return i / (a.length + b.length - i); };
  const chOf = (it) => it.channelId || it.account || it.channel || '';
  function similar(a, b) {
    if (!a || !b) return false;
    if (chOf(a) && chOf(a) === chOf(b)) return true;
    if (jac(toks(a.title), toks(b.title)) >= 0.3) return true;
    return false;
  }
  // history: آخر العناصر لي تفرّج فيهم (الأقدم أولا). يرجّع سبب الاقتراح أو null
  function check(history, n = 3) {
    const h = (history || []).slice(-n); if (h.length < n) return null;
    for (let i = 1; i < h.length; i++) if (!similar(h[i - 1], h[i])) return null;
    return chOf(h[0]) && h.every((x) => chOf(x) === chOf(h[0])) ? 'channel' : 'topic';
  }
  // نختارو أول عنصر جاي ماشي مشابه لآخر واحد (باش «بدّل» يقفز لحاجة مختلفة)
  function nextDifferent(list, from, last) {
    for (let i = from + 1; i < (list || []).length; i++) if (!similar(list[i], last) && list[i].domain !== (last && last.domain)) return i;
    for (let i = from + 1; i < (list || []).length; i++) if (!similar(list[i], last)) return i;
    return -1;
  }
  const api = { check, similar, nextDifferent, toks };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Waste = api;
})(typeof self !== 'undefined' ? self : this);
