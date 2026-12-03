// اكتشاف مصادر حقيقية لمجال جديد: بحث يوتيوب العمومي → قنوات → تحقق بالـRSS (القناة كاينة وفيها فيديوهات على الموضوع)
// بلا مفاتيح وبلا تكلفة. ما نخترعو حتى قناة: كل قناة مقبولة لازم الـRSS تاعها يرجع فيديوهات.
'use strict';
const { tokens } = require('./features');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
// قاموس صغير عربي→إنجليزي/فرنسي لكلمات البزنس الشائعة (ترجمة كلمات البحث بلا API)
const GLOSS = {
  'صناعة': ['manufacturing', 'industrie'], 'صناعه': ['manufacturing', 'industrie'], 'تصنيع': ['manufacturing', 'fabrication'], 'مصنع': ['factory', 'usine'], 'مصانع': ['factories', 'usines'],
  'خط إنتاج': ['production line', 'ligne de production'], 'خطوط الإنتاج': ['production line', 'ligne de production'], 'إنتاج': ['production'], 'آلات': ['machines'], 'الآلات': ['machinery'],
  'تغليف': ['packaging', 'emballage'], 'التغليف': ['packaging', 'emballage'], 'مواد التغليف': ['packaging materials', 'emballage'], 'عطور': ['perfume', 'parfum'], 'العطور': ['perfume', 'parfum'],
  'مستحضرات التجميل': ['cosmetics', 'cosmétiques'], 'تجميل': ['cosmetics'], 'مواد التنظيف': ['cleaning products', 'détergent'], 'منظفات': ['detergent'], 'بلاستيك': ['plastic'], 'ورق': ['paper'],
  'الصين': ['china', 'chine'], 'استيراد': ['import', 'importation'], 'تصدير': ['export'], 'الجزائر': ['algeria', 'algérie'], 'استثمار': ['investment', 'investissement'], 'الاستثمار': ['investment'],
  'عقارات': ['real estate', 'immobilier'], 'تجارة إلكترونية': ['ecommerce'], 'التجارة الإلكترونية': ['ecommerce'], 'تسويق': ['marketing'], 'مبيعات': ['sales'], 'إدارة': ['management'],
  'شركة': ['company'], 'موظف': ['employees'], 'موظفين': ['employees'], 'مشاريع': ['business ideas'], 'مشروع': ['business'], 'الذكاء الاصطناعي': ['artificial intelligence', 'AI'],
  'كاميرات المراقبة': ['cctv', 'security cameras'], 'كاميرات': ['cameras'], 'روبوتات': ['robotics'], 'أتمتة': ['automation'], 'لوجستيك': ['logistics'], 'سلاسل التوريد': ['supply chain'],
  'غذائية': ['food processing'], 'الصناعات الغذائية': ['food processing'], 'نسيج': ['textile'], 'أثاث': ['furniture'], 'زراعة': ['agriculture'], 'طاقة شمسية': ['solar energy'],
};
function translate(q) {
  const out = new Set();
  const keys = Object.keys(GLOSS).sort((a, b) => b.length - a.length);
  let rest = q; const en = [];
  for (const k of keys) if (rest.includes(k)) { en.push(GLOSS[k][0]); rest = rest.replace(k, ' '); }
  if (en.length) out.add([...new Set(en.join(' ').split(' '))].join(' '));
  return [...out];
}
function parseInitial(html) { const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s); if (!m) return null; try { return JSON.parse(m[1]); } catch { return null; } }
function walk(o, fn) { if (Array.isArray(o)) o.forEach((x) => walk(x, fn)); else if (o && typeof o === 'object') { fn(o); for (const v of Object.values(o)) walk(v, fn); } }
const txt = (x) => (x && (x.simpleText || (x.runs || []).map((r) => r.text).join(''))) || '';
function relDate(s, now = Date.now()) { // «3 months ago» → تاريخ تقريبي
  const m = (s || '').match(/(\d+)\s*(seconds?|minutes?|hours?|days?|weeks?|months?|years?|mo|y|w|d|h|m|s)\b/); if (!m) return null;
  const u = m[2]; const k = /^mo/.test(u) ? 'month' : /^y/.test(u) ? 'year' : /^w/.test(u) ? 'week' : /^d/.test(u) ? 'day' : /^h/.test(u) ? 'hour' : /^mi|^m$/.test(u) ? 'minute' : 'second';
  const mult = { second: 1e3, minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6, year: 31536e6 }[k];
  return new Date(now - (+m[1]) * mult).toISOString();
}
const lenSec = (s) => { if (!s) return null; const p = s.split(':').map(Number); return p.reduce((a, b) => a * 60 + b, 0) || null; };
async function search(q, fetchImpl = fetch) {
  const r = await fetchImpl(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en`, { headers: { 'user-agent': UA, 'accept-language': 'en', cookie: 'SOCS=CAI; CONSENT=YES+1' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('search ' + r.status);
  const d = parseInitial(await r.text()); if (!d) throw new Error('search parse');
  const vids = [];
  walk(d, (o) => {
    const v = o.videoRenderer; if (!v || !v.videoId) return;
    const owner = (v.ownerText && v.ownerText.runs && v.ownerText.runs[0]) || {};
    const chId = owner.navigationEndpoint && owner.navigationEndpoint.browseEndpoint && owner.navigationEndpoint.browseEndpoint.browseId;
    if (!chId) return;
    vids.push({ id: v.videoId, title: txt(v.title), channelId: chId, channel: owner.text, duration: lenSec(txt(v.lengthText)), published: relDate(txt(v.publishedTimeText)), views: +(txt(v.viewCountText).replace(/[^\d]/g, '')) || null });
  });
  return vids;
}
async function rss(channelId, fetchImpl = fetch) {
  const r = await fetchImpl(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('rss ' + r.status);
  const xml = await r.text();
  const name = (xml.split('<entry>')[0].match(/<name>([^<]*)<\/name>/) || [])[1] || '';
  const titles = xml.split('<entry>').slice(1).map((e) => (e.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const dec = (x) => x.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return { name: dec(name), titles: titles.map(dec) };
}
// يرجع: { queries, candidates, accepted:[{channelId,name,hits,relevance,rssVideos}], videos:[...] }
async function discover(name, extra = [], opts = {}) {
  const maxCh = opts.maxChannels || 6;
  const queries = [...new Set([name, ...translate(name), ...extra].map((s) => s.trim()).filter(Boolean))].slice(0, 4);
  const qTok = new Set(queries.flatMap((q) => tokens(q)));
  const all = []; const errors = [];
  for (const q of queries) { try { all.push(...(await search(q)).map((v) => ({ ...v, q }))); } catch (e) { errors.push(`${q}: ${e.message}`); } }
  const byCh = new Map();
  for (const v of all) { const c = byCh.get(v.channelId) || { channelId: v.channelId, name: v.channel, hits: 0, match: 0, vids: [] }; c.hits++; if (tokens(v.title).some((t) => qTok.has(t))) c.match++; if (!c.vids.find((x) => x.id === v.id)) c.vids.push(v); byCh.set(v.channelId, c); }
  const cands = [...byCh.values()].sort((a, b) => (b.match * 2 + b.hits) - (a.match * 2 + a.hits)).slice(0, 14);
  const accepted = [];
  for (const c of cands) {
    if (accepted.length >= maxCh) break;
    try {
      const f = await rss(c.channelId);
      if (!f.titles.length) continue;
      const rel = f.titles.filter((t) => tokens(t).some((x) => qTok.has(x))).length / f.titles.length;
      if (c.match >= 1 && rel >= 0.15) accepted.push({ channelId: c.channelId, name: f.name || c.name, hits: c.hits, searchMatches: c.match, relevance: +rel.toFixed(2), rssVideos: f.titles.length });
    } catch (e) { errors.push(`rss ${c.channelId}: ${e.message}`); }
  }
  // فيديوهات البحث نفسها (حتى القديمة القيمة) من القنوات المقبولة، أو لي العنوان تاعها يطابق
  const okCh = new Set(accepted.map((a) => a.channelId));
  const videos = all.filter((v) => okCh.has(v.channelId) || tokens(v.title).filter((t) => qTok.has(t)).length >= 2)
    .filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i).slice(0, 40);
  return { queries, candidates: cands.length, accepted, videos, errors, at: new Date().toISOString() };
}
module.exports = { discover, translate, search, rss };
