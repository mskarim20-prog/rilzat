// ريلزات — سيرفر صغير بلا مكتبات خارجية (Node 18+)
'use strict';
const http = require('http');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const rank = require('./lib/rank');
const { createStore } = require('./lib/store');
const { discover } = require('./lib/discover');
const rules = require('./lib/rules');
const kv = require('./lib/kv');
const auth = require('./lib/auth');
const guard = require('./lib/guard');
const D = require('./lib/domains');
const budget = require('./lib/budget');
const BK = require('./lib/backup');
const REP = require('./lib/report');
const PJ = require('./lib/projects');
const VAL = require('./lib/value');
const SV = require('./lib/saved');
// قيمة عنصر بالمفتاح (للتقرير): من الكاش الحالي برك؛ العناصر لي خرجو من الكاش ما يتحسبوش (ما نخترعوش)
// للخريطة: العنصر بالمفتاح من الكاش، والفيد العام الحالي (فيديوهات + أخبار) — بلا أي بيانات من برّا
function topicInputs() { const m = new Map(); for (const v of cache.videos || []) m.set(itemKey(v), v); for (const n of cache.news || []) m.set(itemKey(n), n); return { itemByKey: (k) => m.get(k) || null, feedItems: [...m.values()] }; }
function valueLookup() { const m = new Map(); for (const v of cache.videos || []) m.set(itemKey(v), v); return (k) => { const it = m.get(k); return it ? VAL.valueScore(it).score : null; }; }
const PROJ = PJ.adapterFrom(process.env); // مطفي افتراضيا؛ التخزين قرار المالك (#6)
const SO = require('./lib/social');
const FIN = require('./lib/finance');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8787);
const YT_KEY = process.env.YOUTUBE_API_KEY || '';
const VOTE_KEY = process.env.VOTE_KEY || '';
const FEEDBACK_LOG = process.env.FEEDBACK_LOG || path.join(process.env.STATE_DIR || path.join(__dirname, 'data'), 'feedback.jsonl');
const VIDEO_DAYS = Number(process.env.VIDEO_DAYS || 7);
const NEWS_DAYS = Number(process.env.NEWS_DAYS || 3);
const REFRESH_MIN = Number(process.env.REFRESH_MIN || 30);

const readJSON = (p, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); } catch { return d; } };
const writeJSON = (p, v) => { try { fs.writeFileSync(path.join(ROOT, p), JSON.stringify(v, null, 1)); } catch (e) { console.error('write', p, e.message); } };
// مجلد الحالة (كاش + تصويتات). في الاستضافة حط STATE_DIR على قرص دائم (مثلا /data)
const STATE_DIR = process.env.STATE_DIR || path.join(ROOT, 'data');
try { fs.mkdirSync(STATE_DIR, { recursive: true }); } catch {}
const stateRead = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(STATE_DIR, f), 'utf8')); } catch { return d; } };
const stateWrite = (f, v) => { try { fs.writeFileSync(path.join(STATE_DIR, f), JSON.stringify(v, null, 1)); } catch (e) { console.error('state', f, e.message); } };
// تخزين خارجي اختياري للتصويتات (Upstash Redis REST، فيه خطة مجانية): ينجو من إعادة تشغيل الاستضافة
const UP_URL = process.env.UPSTASH_REDIS_REST_URL || '', UP_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const store = createStore({ stateDir: STATE_DIR, url: UP_URL, token: UP_TOKEN, prefix: process.env.STORE_PREFIX || 'rilzat:' });
const CUSTOM_DAYS = Number(process.env.CUSTOM_DAYS || 120);

const DOMAINS = [
  ['fin', 'الاستثمار'], ['re', 'العقارات'], ['biz', 'بزنس'], ['china', 'الصين'], ['eng', 'الإنجليزية'],
  ['ecom', 'التجارة الإلكترونية'], ['ai', 'الذكاء الاصطناعي'], ['trade', 'التداول الحلال'], ['money', 'الأموال'], ['cam', 'الكاميرات'], ['ind', 'الصناعة'],
];
const NEWS_QUERIES = {
  ind: ['الصناعة في الجزائر OR مصنع جديد الجزائر OR الإنتاج المحلي الجزائر', 'industrie Algérie OR usine Algérie OR production locale Algérie'],
  fin: ['بورصة الجزائر OR COSOB OR الاستثمار في الجزائر', 'Bourse d\'Alger OR COSOB OR investissement Algérie'],
  re: ['العقار في الجزائر OR الترقية العقارية OR عدل سكنات', 'immobilier Algérie OR promotion immobilière Algérie OR foncier Algérie'],
  biz: ['المؤسسات الناشئة الجزائر OR المقاولاتية الجزائر OR الضرائب الجزائر تجار', 'entreprises Algérie OR startup Algérie OR fiscalité Algérie commerçants'],
  china: ['استيراد الجزائر الصين OR التجارة الخارجية الجزائر استيراد', 'importation Algérie Chine OR commerce extérieur Algérie importateurs'],
  eng: ['تعلم اللغة الإنجليزية الجزائر', 'apprentissage anglais Algérie'],
  ecom: ['التجارة الإلكترونية الجزائر OR الدفع الإلكتروني الجزائر OR شركات التوصيل', 'e-commerce Algérie OR paiement électronique Algérie OR livraison colis Algérie'],
  ai: ['الذكاء الاصطناعي الجزائر OR أدوات الذكاء الاصطناعي للشركات', 'intelligence artificielle Algérie OR IA entreprises Algérie'],
  trade: ['الصيرفة الإسلامية الجزائر OR الصكوك الإسلامية OR الأسهم الحلال', 'finance islamique Algérie OR sukuk Algérie'],
  money: ['سعر الذهب في الجزائر OR بنك الجزائر OR الدينار الجزائري', 'prix de l\'or Algérie OR Banque d\'Algérie OR dinar algérien'],
  cam: ['كاميرات المراقبة الجزائر OR أنظمة الإنذار OR Hikvision OR Dahua', 'vidéosurveillance Algérie OR Hikvision OR Dahua OR caméras de surveillance'],
};

let accounts = readJSON('data/accounts.json', []);
let seed = readJSON('data/seed.json', { videos: [], news: [] });
let social = readJSON('data/social.json', { items: [] });
// فيديوهات TikTok/Instagram/Facebook اختارها البوت وتحقق منها (REQUEST-SOCIAL-BOT-01): ملف في المستودع + فرع social-feed العام (مستضيف ثابت)
let botFile = readJSON('data/social-bot.json', { items: [] });
let botRemote = null; let botRemoteAt = null;
const BOT_FEED_URL = 'https://raw.githubusercontent.com/mskarim20-prog/rilzat/social-feed/social-bot.json';
let blocklist = readJSON('config/blocklist.json', { hide: {}, label: {}, excludeIds: [] });
const loadRules = (bl, prev) => { try { return rules.load(bl); } catch (e) { console.error('[rules] load failed, keeping previous/default rules:', e.message); return prev || rules.load({}); } };
let compiledRules = loadRules(blocklist);
let cache = stateRead('cache.json', { videos: [], news: [], videosAt: null, newsAt: null, errors: [] });
// الحالة الشخصية (تتحمّل من store قبل ما يبدا السرفر): تصويتات، إشارات، تفضيلات، مجالات مضافة
let feedback = { votes: [] };
let signals = { items: [] };
let prefs = { priority: {}, mode: 'none', blocked: [], excludedTopics: [] };
let backups = { list: [] }; // فهرس النسخ الاحتياطية [{key, at, votes, signals}] (حتى 10)
let usocial = SO.normalize({ items: [] }); // روابط المالك من TikTok/Instagram/Facebook (خاصة، مخزنة في store فقط)
let usaved = { items: [] }; // المحفوظات (F-30) متزامنة بين الأجهزة — المالك برك
let udomains = D.normalize({ list: [] }); // [{code,name,keywords,status,channels,videos,paused,createdAt}]
let stateReady = !store.remote; // بلا Redis نخدموا من الملفات؛ كي Redis موجود لازم load ينجح قبل أي كتابة
async function loadState() {
  // التوافق مع النسخة القديمة: feedback.json المحلي إذا ما كانش في store
  const legacy = stateRead('feedback.json', null);
  feedback = await store.load('feedback', legacy || { votes: [] });
  signals = await store.load('signals', stateRead('signals.json', { items: [] }));
  prefs = { priority: {}, mode: 'none', blocked: [], excludedTopics: [], ...(await store.load('prefs', {})) };
  udomains = D.normalize(await store.load('domains', { list: [] }));
  usocial = SO.normalize(await store.load('social', { items: [] }));
  usaved = SV.normalize(await store.load('saved', { items: [] }));
  { const b = await store.load('backups', { list: [] }); backups = { list: Array.isArray(b && b.list) ? b.list.filter((x) => x && /^backup:\d{10,16}$/.test(x.key)) : [] }; }
  stateReady = true;
  console.log(`[state] ${store.remote ? 'Upstash' : 'local'} prefix=${store.prefix} votes=${feedback.votes.length} signals=${signals.items.length} domains=${udomains.list.length}`);
}
const saveFeedback = () => { stateWrite('feedback.json', feedback); return store.save('feedback', feedback); };
const saveSignals = () => store.save('signals', signals);
const savePrefs = () => store.save('prefs', prefs);
const saveDomains = () => store.save('domains', udomains);
const saveSocial = () => store.save('social', usocial);
// عناصر البوت للفيد: نتحققو منها كل مرة (شكل الرابط، الحساب، التاريخ، المجال، قواعد المحتوى). المالك برك (نفس سياسة روابط المالك)
function botSocial() {
  const map = new Map();
  for (const src of [botFile, botRemote]) for (const x of (src && Array.isArray(src.items) ? src.items : [])) if (x && typeof x === 'object') map.set(`${x.platform}:${x.id}`, x);
  return SO.botItems({ items: [...map.values()] }, (c) => D.isKnown(DOMAINS, udomains, c), (t) => (checkRules(t || '', 'video').hide ? 'rules' : null)).items;
}
// جلب فرع social-feed: رابط ثابت في الكود (ماشي من المستعمل)، بلا تحويلات، 8 ثواني، سقف 256KB. seam للاختبارات: SOCIAL_BOT_FIXTURE
async function refreshBotFeed() {
  try {
    let j;
    if (process.env.DISABLE_REFRESH) { if (!process.env.SOCIAL_BOT_FIXTURE) return; j = JSON.parse(fs.readFileSync(process.env.SOCIAL_BOT_FIXTURE, 'utf8')); }
    else {
      const r = await fetch(BOT_FEED_URL, { redirect: 'manual', headers: { 'user-agent': 'rilzat' }, signal: AbortSignal.timeout(8000) });
      if (r.status !== 200) { console.log('[social-bot] feed status', r.status); return; }
      const t = (await r.text()); if (t.length > 262144) { console.log('[social-bot] feed too large'); return; }
      j = JSON.parse(t);
    }
    if (!j || typeof j !== 'object' || !Array.isArray(j.items)) return;
    // فرز أولي للشكل (review #23)؛ التحقق الكامل في SO.botItems عند كل استعمال
    botRemote = { items: j.items.filter((x) => x && typeof x === 'object' && !Array.isArray(x) && x.verified_by === 'bot' && typeof x.url === 'string' && typeof x.id === 'string').slice(0, SO.BOT_MAX) }; botRemoteAt = new Date().toISOString();
    console.log(`[social-bot] feed items=${botRemote.items.length}`);
  } catch (e) { console.log('[social-bot] feed error', e.name || 'error'); }
}
const saveSaved = () => store.save('saved', usaved);
const saveBackups = () => store.save('backups', backups);
const allDomains = () => D.all(DOMAINS, udomains).map((x) => [x.code, x.name]); // بالترتيب وبالأسماء المعدّلة
const activeDomains = () => D.all(DOMAINS, udomains).filter((x) => !x.archived && !x.paused).map((x) => [x.code, x.name]);
const baseOf = (ch) => baseDomain[ch];
const domainName = (c) => (allDomains().find(([k]) => k === c) || [])[1] || c;
// الدخول والحدود: lib/auth.js (كوكي جلسة + المفتاح القديم) و lib/guard.js (حجم الجسم، معدّل، رؤوس الأمان)
const readBody = (req, max = 4000) => guard.readJSON(req, max);

// ---------- helpers ----------
const decode = (s = '') => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]) : ''; };
const attr = (xml, name, a) => { const m = xml.match(new RegExp(`<${name}[^>]*\\s${a}="([^"]*)"`)); return m ? decode(m[1]) : ''; };
async function get(url, opts = {}) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (rilzat)', ...(opts.headers || {}) }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return opts.json ? r.json() : r.text();
}
async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = { error: String(e.message || e) }; } } }));
  return out;
}
const lc = (s) => (s || '').toLowerCase();
const VIDEO_ONLY = new Set(['school_exam', 'ads_low_value']);
function checkRules(text, kind, id) {
  const t = lc(text);
  if (id && (blocklist.excludeIds || []).includes(id)) return { hide: 'excluded' };
  let pol = null;
  try { pol = rules.politicalHit(text, compiledRules); } catch (e) { console.error('[rules] match', e.message); }
  if (pol) return { hide: pol.cat, hit: pol.hit };
  for (const [cat, words] of Object.entries(blocklist.hide || {})) {
    if (kind === 'news' && VIDEO_ONLY.has(cat)) continue;
    if (words.some((w) => t.includes(lc(w)))) return { hide: cat };
  }
  if (kind === 'video' && blocklist.hideHashtagOnlyTitles && /^\s*(#\S+\s*)+$/.test(text)) return { hide: 'hashtag_only' };
  const labels = [];
  for (const [cat, v] of Object.entries(blocklist.label || {})) if (v.words.some((w) => t.includes(lc(w)))) labels.push({ cat, text: v.text });
  return { labels };
}
function applyContentRules(items, kind) {
  let polCh = {};
  if (kind !== 'news') { try { polCh = rules.politicalChannels(items, compiledRules); } catch (e) { console.error('[rules] channels', e.message); } }
  const kept = [], hidden = [];
  for (const it of items) {
    if (kind !== 'news') { const hb = rules.halalBlock(it); if (hb) { hidden.push({ it, reason: hb.hide, hit: hb.hit }); continue; } }
    const r = checkRules(`${it.title || ''} ${it.description || ''}`, kind, it.id);
    if (r.hide) { hidden.push({ it, reason: r.hide, hit: r.hit }); continue; }
    const ch = it.channelId || it.account;
    if (kind !== 'news' && ch && polCh[ch]) { hidden.push({ it, reason: 'political_channel', hit: polCh[ch].name }); continue; }
    kept.push({ ...it, labels: it.labels || r.labels || [] });
  }
  return { kept, hidden, blockedChannels: polCh };
}
const primaryDomain = {};
for (const a of accounts) if (a.platform === 'youtube' && !primaryDomain[a.channelId]) primaryDomain[a.channelId] = a.domain;
const baseDomain = { ...primaryDomain };
const channelName = {};
for (const a of accounts) if (a.platform === 'youtube') channelName[a.channelId] = channelName[a.channelId] || a.name;

// ---------- YouTube ----------
async function fetchChannel(channelId) {
  const xml = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`);
  const author = tag(xml.split('<entry>')[0], 'name');
  return xml.split('<entry>').slice(1).map((e) => {
    const id = tag(e, 'yt:videoId');
    const link = attr(e, 'link', 'href');
    return {
      platform: 'youtube', id, title: tag(e, 'title'), channel: author || channelName[channelId], channelId,
      published: tag(e, 'published'), short: link.includes('/shorts/'),
      description: tag(e, 'media:description').slice(0, 400),
      stats: { views: +attr(e, 'media:statistics', 'views') || null, likes: +attr(e, 'media:starRating', 'count') || null, comments: null, asOf: new Date().toISOString(), source: 'rss' },
    };
  });
}
async function ytApiStats(ids) {
  if (!YT_KEY || !ids.length) return {};
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const j = await get(`https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails&id=${ids.slice(i, i + 50).join(',')}&key=${YT_KEY}`, { json: true });
    for (const it of j.items || []) {
      const d = it.contentDetails.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || [];
      out[it.id] = { views: +it.statistics.viewCount || null, likes: +it.statistics.likeCount || null, comments: +it.statistics.commentCount || null,
        duration: (+d[1] || 0) * 3600 + (+d[2] || 0) * 60 + (+d[3] || 0), asOf: new Date().toISOString(), source: 'youtube-api' };
    }
  }
  return out;
}
async function refreshVideos() {
  // نعاودو نحسبو مجال القنوات المكتشفة في كل تحديث (باش مجال محذوف ما يبقاش لاصق في القنوات)
  for (const k of Object.keys(primaryDomain)) if (!baseDomain[k]) delete primaryDomain[k];
  for (const d of udomains.list) for (const c of d.channels || []) { if (!primaryDomain[c.channelId]) primaryDomain[c.channelId] = d.code; channelName[c.channelId] = channelName[c.channelId] || c.name; }
  const custom = new Set(udomains.list.filter((d) => !d.paused).flatMap((d) => (d.channels || []).filter((c) => D.sourceStatus(udomains, d.code, c.channelId) === 'active').map((c) => c.channelId)));
  const chans = [...new Set([...accounts.filter((a) => a.platform === 'youtube' && D.sourceStatus(udomains, baseDomain[a.channelId], a.channelId) === 'active').map((a) => a.channelId), ...custom])];
  const res = await pool(chans, 6, fetchChannel);
  const errors = [];
  const since = Date.now() - VIDEO_DAYS * 864e5;
  const byId = new Map();
  cache.channelLast = cache.channelLast && typeof cache.channelLast === 'object' ? cache.channelLast : {};
  res.forEach((r, i) => {
    if (!Array.isArray(r)) { errors.push(`${chans[i]}: ${r && r.error}`); return; }
    // الخمول: آخر فيديو منشور في RSS (مهما كان قديم)؛ فشل الجلب ما يبدّلش المعلومة القديمة
    const last = r.reduce((m, v) => { const t = Date.parse(v.published); return Number.isFinite(t) && t > m ? t : m; }, 0);
    if (last) cache.channelLast[chans[i]] = new Date(last).toISOString(); else if (r.length === 0) cache.channelLast[chans[i]] = cache.channelLast[chans[i]] || null;
    const lim = custom.has(chans[i]) ? Date.now() - CUSTOM_DAYS * 864e5 : since;
    for (const v of r) if (Date.parse(v.published) >= lim) byId.set(v.id, { ...v, domain: primaryDomain[v.channelId], discovered: custom.has(chans[i]) || undefined });
  });
  // فيديوهات البحث تاع المجالات المضافة (حتى القديمة لي فيها قيمة)
  for (const d of udomains.list) { if (d.paused) continue; for (const v of d.videos || []) if (!byId.has(v.id)) byId.set(v.id, { platform: 'youtube', id: v.id, title: v.title, channel: v.channel, channelId: v.channelId, published: v.published || d.createdAt, duration: v.duration || undefined, short: (v.duration || 999) <= 60, description: '', domain: d.code, discovered: true, stats: { views: v.views, likes: null, comments: null, asOf: d.updatedAt || d.createdAt, source: 'youtube-search' } }); }
  const raw = [];
  for (const s of seed.videos) { // المختارة يدويا: نحدثو الأرقام من RSS بلا ما نمسحو التعليقات
    const live = byId.get(s.id);
    const stats = live ? { ...s.stats, views: live.stats.views ?? s.stats.views, likes: live.stats.likes ?? s.stats.likes, asOf: live.stats.asOf, source: 'rss + yt-dlp' } : s.stats;
    raw.push({ ...s, stats, short: live ? live.short : s.short });
    byId.delete(s.id);
  }
  for (const v of byId.values()) raw.push({ ...v, curated: false });
  const passed = applyContentRules(raw, 'video');
  const list = passed.kept;
  cache.blockedChannels = passed.blockedChannels;
  if (passed.hidden.length) console.log(`[rules] videos hidden ${passed.hidden.length} · channels blocked ${Object.keys(passed.blockedChannels).length}`);
  const api = await ytApiStats(list.map((v) => v.id)).catch((e) => { errors.push('api: ' + e.message); return {}; });
  for (const v of list) if (api[v.id]) { v.stats = api[v.id]; v.duration = api[v.id].duration; }
  cache.videos = list; cache.videosAt = new Date().toISOString(); cache.videoErrors = errors;
  stateWrite('cache.json', cache);
  console.log(`[videos] ${list.length} (errors ${errors.length})`);
}

// ---------- News ----------
async function fetchNews(domain, q, lang) {
  const ceid = lang === 'ar' ? 'DZ:ar' : 'DZ:fr';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:' + NEWS_DAYS + 'd')}&hl=${lang}&gl=DZ&ceid=${ceid}`;
  const xml = await get(url);
  return xml.split('<item>').slice(1).map((it) => {
    let title = tag(it, 'title');
    const source = tag(it, 'source');
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    return { domain, title, source, sourceUrl: attr(it, 'source', 'url'), url: tag(it, 'link'), published: new Date(tag(it, 'pubDate')).toISOString(), lang, curated: false, via: 'Google News' };
  });
}
async function refreshNews() {
  const jobs = [];
  for (const [d, qs] of Object.entries(NEWS_QUERIES)) { jobs.push([d, qs[0], 'ar']); jobs.push([d, qs[1], 'fr']); }
  const res = await pool(jobs, 4, (j) => fetchNews(...j));
  const errors = [];
  const since = Date.now() - NEWS_DAYS * 864e5;
  const norm = (t) => lc(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 60);
  const seenT = new Set(seed.news.map((n) => norm(n.title)));
  const per = {};
  const raw = seed.news.map((n) => ({ ...n }));
  res.forEach((r, i) => {
    if (!Array.isArray(r)) { errors.push(`${jobs[i][0]}/${jobs[i][2]}: ${r && r.error}`); return; }
    for (const n of r) {
      if (Date.parse(n.published) < since) continue;
      const key = norm(n.title);
      if (seenT.has(key)) continue;
      per[n.domain] = (per[n.domain] || 0) + 1;
      if (per[n.domain] > 8) continue;
      seenT.add(key);
      raw.push({ ...n });
    }
  });
  const passed = applyContentRules(raw, 'news');
  const list = passed.kept;
  if (passed.hidden.length) console.log(`[rules] news hidden ${passed.hidden.length}`);
  cache.news = list; cache.newsAt = new Date().toISOString(); cache.newsErrors = errors;
  stateWrite('cache.json', cache);
  console.log(`[news] ${list.length} (errors ${errors.length})`);
}

// ---------- API ----------
const itemKey = (it) => (it.platform ? `${it.platform}:${it.id || it.url}` : `news:${it.url}`);
const FR = require('./lib/fresh');
const SEED_VIDEOS = 60, SEED_NEWS = 25; // حجم اللقطة العامة (/seed.json)
function feed(tab, domain, personal, owner) {
  let items;
  if (tab === 'news') items = applyContentRules(cache.news.map((n) => ({ ...n, kind: 'news', key: itemKey(n) })), 'news').kept;
  else {
    const soc = [...(social.items || []).map((s) => ({ ...s, kind: 'video', id: s.url, key: `${s.platform}:${s.url}` })), ...(owner ? SO.feedItems(usocial).filter((i) => D.isKnown(DOMAINS, udomains, i.domain)) : []), ...(personal ? botSocial().filter((b) => !owner || !usocial.items.some((x) => SO.idKey(x) === `${b.platform}:${SO.parse(b.url).id}`)) : [])]; // روابط المالك اليدوية: جلسة برك. فيديوهات البوت: أي دخول (جلسة ولا مفتاح التصويت)، ماشي الزوار
    items = applyContentRules([...cache.videos.map((v) => ({ ...v, kind: 'video', key: itemKey(v) })), ...soc], 'video').kept;
  }
  if (owner) items = items.filter((i) => !D.isHidden(udomains, i)); // مجال مؤرشف أو مصدر مكتوم/محذوف: أثر إعدادات المالك (جلسة) فقط
  else items = items.filter((i) => !i.discovered && !(i.verifiedBy === 'bot' && D.isHidden(udomains, i))); // مصادر الاكتشاف الخاصة ما تبانش للعموم؛ ومجال أرشفو المالك ما يبانش فيه حتى فيديو بوت لمفتاح التصويت
  if (personal && Array.isArray(prefs.platformsOff) && prefs.platformsOff.length) items = items.filter((i) => !i.platform || !prefs.platformsOff.includes(i.platform));
  if (domain && domain !== 'all') items = items.filter((i) => i.domain === domain);
  const listed = new Set(accounts.map((a) => a.channelId || a.account).filter(Boolean));
  if (!personal) items = items.filter((i) => !i.domain || !String(i.domain).startsWith('u_'));
  const paused = personal ? udomains.list.filter((d) => d.paused).map((d) => d.code) : [];
  items = items.map((i) => (i.domain && i.domain.startsWith('u_') ? { ...i, domainName: domainName(i.domain) } : i));
  // v35: فيديو واحد برك (ID أصلي) حتى كان من مصدرين/مجالين؛ وللمستعمل الشخصي: لي شافو ما يرجعش
  if (tab !== 'news') {
    items = FR.dedupeById(items);
    if (personal) { const seen = FR.seenSet(signals.items, (k) => FR.canonId({ key: k, ...keyParts(k) })); if (seen.size) items = items.filter((i) => !seen.has(FR.canonId(i))); }
  }
  const votes = personal ? feedback.votes : [];
  const sigs = personal ? signals.items : [];
  const pr = personal ? prefs : { priority: {}, mode: 'none', blocked: [], excludedTopics: [] };
  const ranked = rank.rankItems(items, votes, { now: Date.now(), signals: sigs, prefs: pr, trust: owner ? D.trustMap(udomains) : {}, listedChannels: listed, pausedDomains: domain && domain !== 'all' ? [] : paused, newDomains: personal ? udomains.list.filter((d) => d.code.startsWith('u_') && Date.now() - Date.parse(d.createdAt) < 7 * 864e5).map((d) => d.code) : [] });
  return tab === 'news' ? ranked : FR.interleaveReels(FR.freshOrder(ranked)).map((x) => ({ ...x, cid: FR.canonId(x) }));
}
// المفتاح (platform:id أو platform:url) → أجزاء باش canonId يفهمو
const keyParts = (k) => { const i = String(k).indexOf(':'); const p = i > 0 ? k.slice(0, i) : ''; const rest = i > 0 ? k.slice(i + 1) : ''; return p === 'youtube' ? { platform: p, id: rest } : { platform: p, url: rest }; };
const cleanKeywords = D.cleanKeywords;
const validDomainCode = D.validCode;
const discovering = new Set();
async function persist(res, saver) {
  if (store.remote && !stateReady) { send(res, 503, { ok: false, error: 'store', persisted: false }); return false; }
  const ok = await saver();
  if (ok === false) { send(res, 503, { ok: false, error: 'store', persisted: false }); return false; }
  return true;
}
// معاملة واحدة: قراءة/تحقق/تعديل/حفظ/تأكيد متسلسلة (قفل واحد)، وإذا فشل الحفظ نرجّعو الذاكرة لنسخة ما قبل المعاملة
// (وما نخلّيش المخزن البعيد نص نص). ما كاين لا لقطة قديمة تتراجع بعد تعديل ناجح لطلب آخر، ولا اكتشاف يتداخل.
let txChain = Promise.resolve();
const withLock = (fn) => { const p = txChain.then(fn, fn); txChain = p.catch(() => {}); return p; };
const TX = { feedback: [() => feedback, (v) => (feedback = v), () => saveFeedback()], signals: [() => signals, (v) => (signals = v), () => saveSignals()], prefs: [() => prefs, (v) => (prefs = v), () => savePrefs()], domains: [() => udomains, (v) => (udomains = D.normalize(v)), () => saveDomains()] , social: [() => usocial, (v) => (usocial = v), () => saveSocial()] , backups: [() => backups, (v) => (backups = v), () => saveBackups()], saved: [() => usaved, (v) => (usaved = v), () => saveSaved()] };
async function txLocked(res, names, fn) {
  const snap = Object.fromEntries(names.map((n) => [n, JSON.stringify(TX[n][0]())]));
  const rollback = () => names.forEach((n) => TX[n][1](JSON.parse(snap[n])));
  let r;
  try { r = fn(); } catch (e) { rollback(); throw e; }
  if (!r || !r.ok) { rollback(); return send(res, (r && r.status) || 400, { ok: false, error: (r && r.error) || 'bad', ...((r && r.extra) || {}) }); }
  if (store.remote && !stateReady) { rollback(); return send(res, 503, { ok: false, error: 'store', persisted: false }); }
  const results = [];
  for (const n of names) results.push(await TX[n][2]());
  if (results.some((x) => x === false)) {
    rollback();
    for (let i = 0; i < names.length; i++) if (results[i] !== false) { try { await TX[names[i]][2](); } catch {} } // رجّع النسخة القديمة للي تسجلو
    return send(res, 503, { ok: false, error: 'store', persisted: false });
  }
  if (r.after) { try { r.after(); } catch (e) { console.error('[tx] after', e.message); } }
  return send(res, r.http || 200, typeof r.body === 'function' ? r.body() : (r.body || { ok: true, persisted: true }));
}
// نسخة احتياطية لحالة التعلم (داخل القفل). ترجع المفتاح أو null إذا فشل الحفظ
async function makeBackup() {
  const ts = Date.now(); const key = 'backup:' + ts;
  const ok = await store.save(key, { feedback, signals, prefs, at: new Date(ts).toISOString() });
  return ok === false ? null : key;
}
function indexBackup(key) {
  backups.list.push({ key, at: new Date(+key.slice(7)).toISOString(), votes: feedback.votes.length, signals: signals.items.length });
  const gone = []; while (backups.list.length > 10) gone.push(backups.list.shift().key);
  return () => { for (const k of gone) store.del(k).catch(() => {}); }; // نمسحو القدام غير بعد ما المعاملة تنجح
}
const tx = (res, names, fn) => withLock(() => txLocked(res, names, fn));
const mutateDomains = (res, fn, after) => tx(res, ['domains'], () => { const r = fn(); return r && r.ok && after ? { ...r, after } : r; });
let SEC = {};
// v38 الخفة: ضغط brotli/gzip للنصوص (JSON، JS، CSS، HTML). الفيد كان ~270KB خام على 4G؛ مضغوط ~6 مرات أصغر
const COMPRESSIBLE = /^(application\/(json|manifest\+json|javascript)|text\/|image\/svg)/;
function pickEnc(res) { const ae = String(res._ae || ''); return /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : ''; }
function compress(buf, enc, quality) {
  if (enc === 'br') return zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } });
  return zlib.gzipSync(buf, { level: quality > 6 ? 9 : 6 });
}
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  let buf = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const h = { ...SEC, 'content-type': type, 'cache-control': 'no-store', ...extra };
  if (!h['content-encoding'] && COMPRESSIBLE.test(type) && Buffer.byteLength(buf) > 1024) {
    const enc = pickEnc(res); h.vary = 'Accept-Encoding';
    if (enc) { try { buf = compress(Buffer.from(buf), enc, 5); h['content-encoding'] = enc; } catch {} }
  }
  res.writeHead(code, h);
  res.end(buf);
}
// الملفات الثابتة: نضغطوهم مرة وحدة (أقوى ضغط) ونخلّيوهم في الذاكرة. index.html: الـCSS يتحط داخلو (inline) باش ما يكونش طلب يحبس الرسم
const STATIC_MEMO = new Map();
function staticBody(f, p, data, enc) {
  const k = f + '|' + enc; let st; try { st = fs.statSync(f).mtimeMs; } catch { st = 0; }
  const m = STATIC_MEMO.get(k); if (m && m.st === st) return m;
  let raw = data;
  if (p === '/index.html') raw = Buffer.from(inlineCss(String(data)));
  const type = MIME[path.extname(f)] || 'application/octet-stream';
  const out = { st, raw, body: raw, enc: '' };
  if (enc && COMPRESSIBLE.test(type) && raw.length > 1024) { try { out.body = compress(raw, enc, 11); out.enc = enc; } catch {} }
  STATIC_MEMO.set(k, out); return out;
}
function inlineCss(html) {
  return html.replace(/<link rel="stylesheet" href="\/app\.css\?v=(\d+)">/, (all, v) => { try { const css = fs.readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8'); return `<style data-v="${v}">${css.replace(/<\/style/gi, '')}</style>`; } catch { return all; } });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  SEC = guard.headers(req); res._ae = req.headers['accept-encoding'] || '';
  try {
    if (u.pathname === '/healthz') return send(res, 200, { ok: true, store: store.remote ? 'upstash' : 'file', ready: stateReady });
    const isPost = req.method === 'POST';
    if (isPost && !guard.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (isPost && u.pathname.startsWith('/api/') && !guard.limit(req, 'w', 240, 60e3)) return send(res, 429, { error: 'rate' });
    const me = auth.who(req, u); // 'session' | 'key' | ''
    // صلاحيتان فقط (lib/auth.js): vote = جلسة أو المفتاح القديم VOTE_KEY (تصويت/إشارات/قراءة /api/votes)
    //                          settings = جلسة بكلمة السر فقط (تفضيلات، مجالات، مصادر، ذكاء التوصيات، إعادة الضبط، الميزانية)
    const canVote = auth.allow(me, 'vote');
    const canSettings = auth.allow(me, 'settings');
    if (u.pathname === '/api/login' && isPost) {
      if (!auth.loginEnabled()) return send(res, 404, { error: 'login off' });
      if (!guard.limit(req, 'login', 8, 15 * 60e3)) return send(res, 429, { error: 'rate' });
      const b = await guard.readJSON(req, 1000);
      if (!b || !auth.checkPassword(b.password)) { await new Promise((r) => setTimeout(r, 400)); return send(res, 401, { error: 'password' }); }
      return send(res, 200, { ok: true }, undefined, { 'set-cookie': auth.setCookie(auth.makeSession()) });
    }
    if (u.pathname === '/api/logout' && isPost) return send(res, 200, { ok: true }, undefined, { 'set-cookie': auth.clearCookie() });
    if (u.pathname === '/api/me') return send(res, 200, { authed: !!me, via: me || null, login: auth.loginEnabled(), store: store.remote ? 'upstash' : 'file' });
    if (u.pathname === '/api/budget') { if (!canSettings) return send(res, 403, { error: 'auth' }); return send(res, 200, await budget.status()); }
    if (u.pathname === '/api/meta') {
      const publicDomains = DOMAINS.slice(); // العموم: القائمة الأصلية دايما (إعدادات المالك ما تأثرش)
      const domains = canSettings ? activeDomains() : publicDomains;
      return send(res, 200, { domains, store: store.remote ? 'upstash' : 'local', videosAt: cache.videosAt, newsAt: cache.newsAt, liveComments: !!YT_KEY, features: { projects: !!PROJ.enabled }, votesNeedKey: auth.needed(), login: auth.loginEnabled(), authed: me === 'session', via: me || null, counts: { videos: cache.videos.length + (social.items || []).length, news: cache.news.length, videoErrors: (cache.videoErrors || []).length, newsErrors: (cache.newsErrors || []).length, blockedChannels: Object.keys(cache.blockedChannels || {}).length } });
    }
    if (u.pathname === '/api/feed') { const personal = canVote; const out = feed(u.searchParams.get('tab') || 'videos', u.searchParams.get('domain'), personal, canSettings); return send(res, 200, personal ? out : out.map((x) => ({ ...x, myVote: null }))); }
    if (u.pathname === '/api/stats') {
      const id = u.searchParams.get('id');
      if (YT_KEY) { const s = await ytApiStats([id]); if (s[id]) return send(res, 200, s[id]); }
      const v = cache.videos.find((x) => x.id === id);
      return send(res, 200, v ? v.stats : {});
    }
    if (u.pathname === '/api/comments') {
      const id = u.searchParams.get('id');
      if (!YT_KEY) return send(res, 200, { available: false, reason: 'التعليقات المباشرة تحتاج مفتاح YOUTUBE_API_KEY في السيرفر.' });
      const j = await get(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&order=time&maxResults=20&textFormat=plainText&videoId=${encodeURIComponent(id)}&key=${YT_KEY}`, { json: true });
      return send(res, 200, { available: true, asOf: new Date().toISOString(), comments: (j.items || []).map((c) => { const s = c.snippet.topLevelComment.snippet; return { author: s.authorDisplayName, text: s.textOriginal || s.textDisplay, likes: s.likeCount, published: s.publishedAt }; }) });
    }
    if (u.pathname === '/api/feedback' && req.method === 'POST') {
      if (!canVote) return send(res, 403, { error: 'vote key' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'bad' });
      if (!['like', 'dislike', 'clear'].includes(b.vote) || typeof b.key !== 'string' || !b.key || b.key.length > 600) return send(res, 400, { error: 'bad' });
      const all = [...cache.videos.map((v) => ({ ...v, kind: 'video', key: itemKey(v) })), ...cache.news.map((n) => ({ ...n, kind: 'news', key: itemKey(n) })), ...(social.items || []).map((s) => ({ ...s, kind: 'video', key: `${s.platform}:${s.url}` })), ...(canSettings ? SO.feedItems(usocial) : []), ...botSocial()];
      const it = all.find((x) => x.key === b.key);
      const REASONS = ['topic', 'shallow', 'known', 'creator', 'long', 'unreliable', 'dup', 'goals', 'block_account'];
      const blocking = b.vote === 'dislike' && b.reason === 'block_account' && canSettings;
      let rec = null;
      return tx(res, blocking ? ['feedback', 'prefs'] : ['feedback'], () => {
        feedback.votes = feedback.votes.filter((v) => v.key !== b.key);
        if (b.vote !== 'clear' && !it) { // العنصر خرج من الكاش: نسجلو التصويت بالحد الأدنى بدل ما يضيع بصمت (كان يرجع persisted:true وهو ما تسجلش)
          rec = { key: b.key, vote: b.vote, ts: Date.now(), ...(b.vote === 'dislike' && REASONS.includes(b.reason) ? { reason: b.reason } : {}), kind: b.key.startsWith('news:') ? 'news' : 'video', partial: true };
          feedback.votes.push(rec);
        }
        if (b.vote !== 'clear' && it) {
          rec = { key: b.key, vote: b.vote, ts: Date.now(), ...(b.vote === 'dislike' && REASONS.includes(b.reason) ? { reason: b.reason } : {}), kind: it.kind, domain: it.domain, channel: it.channelId || it.account || it.source, channelName: it.channel || it.account || it.source, short: !!it.short, title: it.title, tokens: rank.tokens(it.title), depth: rank.features(it).depth };
          feedback.votes.push(rec);
          if (rec.reason === 'block_account' && canSettings && rec.channel && !prefs.blocked.includes(rec.channel)) { prefs.blocked.push(rec.channel); prefs.blockedNames = { ...(prefs.blockedNames || {}), [rec.channel]: rec.channelName }; }
        }
        return { ok: true, body: () => ({ ok: true, votes: feedback.votes.length, persisted: true }), after: () => { if (rec) { try { fs.appendFileSync(FEEDBACK_LOG, JSON.stringify({ ...rec, at: new Date().toISOString() }) + '\n'); } catch {} } } };
      });
    }
    if (u.pathname === '/api/signal' && req.method === 'POST') {
      if (!canVote) return send(res, 403, { error: 'vote key' });
      const b = await readBody(req, 2000); if (!b) return send(res, 400, { error: 'bad' });
      if (!['watch', 'skip', 'complete', 'rewatch', 'save', 'unsave', 'share', 'idea', 'more', 'applicable', 'less'].includes(b.type) || typeof b.key !== 'string' || !b.key || b.key.length > 600) return send(res, 400, { error: 'bad' });
      const it = cache.videos.map((v) => ({ ...v, key: itemKey(v) })).find((x) => x.key === b.key) || (social.items || []).map((s) => ({ ...s, key: `${s.platform}:${s.url}` })).find((x) => x.key === b.key) || [...(canSettings ? SO.feedItems(usocial) : []), ...botSocial()].find((x) => x.key === b.key);
      if (!it) return send(res, 200, { ok: false, reason: 'unknown item' });
      const rec = { key: b.key, type: b.type, ms: Math.max(0, Math.min(36e5, +b.ms || 0)), pct: Math.max(0, Math.min(1, +b.pct || 0)), ts: Date.now(), kind: 'video', domain: it.domain, channel: it.channelId || it.account, channelName: it.channel || it.account, short: !!it.short, title: it.title, tokens: rank.tokens(it.title), ...(b.seen === true && FR.VIEW.includes(b.type) ? { seen: true } : {}) };
      return tx(res, ['signals'], () => {
        // آخر إشارة من كل نوع لكل فيديو تبقى؛ كل إشارات المشاهدة (watch/skip/complete/rewatch) يتبدلو بيناتهم: الجديدة تحل بلاصة القديمة
        const VIEW = FR.VIEW; // ['watch','skip','complete','rewatch'] — نفس القائمة لي يستعملها seenSet (قبل كانت بلا rewatch، فكان rewatch قصير يمسح seen)
        // v35: «شفتو» لاصق: إذا إشارة مشاهدة قديمة لنفس الفيديو كانت seen (علَم seen:true، ولا watch/complete/rewatch ≥ 2 ثواني)،
        // الإشارة الجديدة تاخذ seen:true حتى كانت قصيرة وبلا علَم. هكذا الفيديو ما يرجعش للفيد. إشارات save/share… ما تأثرش.
        const was = signals.items.some((x) => x.key === b.key && VIEW.includes(x.type) && VIEW.includes(b.type) && FR.seenSet([x]).size > 0);
        if (was) rec.seen = true;
        signals.items = signals.items.filter((x) => !(x.key === b.key && (x.type === b.type || (VIEW.includes(x.type) && VIEW.includes(b.type)) || (b.type === 'unsave' && x.type === 'save'))));
        if (b.type !== 'unsave') signals.items.push(rec);
        signals.items = signals.items.slice(-3000);
        return { ok: true, body: { ok: true, persisted: true }, after: () => { try { fs.appendFileSync(FEEDBACK_LOG, JSON.stringify({ ...rec, signal: true, at: new Date().toISOString() }) + '\n'); } catch {} } };
      });
    }
    if (u.pathname === '/api/insights') return !canSettings ? send(res, 403, { error: 'auth' }) : send(res, 200, { ...rank.insights(feedback.votes, signals.items, { ...prefs, domainNames: Object.fromEntries(allDomains()) }, cache.videos, Date.now()), domains: allDomains(), blockedNames: prefs.blockedNames || {}, platformsOff: prefs.platformsOff || [], store: store.remote ? 'upstash' : 'local' });
    if (u.pathname === '/api/prefs') {
      if (req.method !== 'POST') return canSettings ? send(res, 200, prefs) : send(res, 403, { error: 'auth' });
      if (!canSettings) return send(res, 403, { error: 'vote key' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'bad' });
      return tx(res, b.unblock ? ['prefs', 'feedback'] : ['prefs'], () => {
        if (b.priority && typeof b.priority === 'object') for (const [d, v] of Object.entries(b.priority)) { if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, status: 400, error: 'priority' }; prefs.priority[d] = Math.max(-2, Math.min(2, Math.round(v))); }
        if (typeof b.mode === 'string' && rank.MODES[b.mode]) prefs.mode = b.mode;
        if (b.unblock) prefs.blocked = prefs.blocked.filter((c) => c !== b.unblock);
        if (b.block && !prefs.blocked.includes(b.block)) prefs.blocked.push(b.block);
        if (b.unblock) feedback.votes = feedback.votes.filter((v) => !(v.reason === 'block_account' && v.channel === b.unblock));
        if (b.excludeTopic) { const t = rank.tokens(b.excludeTopic)[0]; if (t && !prefs.excludedTopics.includes(t)) prefs.excludedTopics.push(t); }
        if (b.includeTopic) prefs.excludedTopics = prefs.excludedTopics.filter((t) => t !== b.includeTopic);
        if (b.platformsOff !== undefined) { if (!Array.isArray(b.platformsOff) || b.platformsOff.some((x) => !['youtube', ...SO.PLATFORMS].includes(x))) return { ok: false, status: 400, error: 'platforms' }; prefs.platformsOff = [...new Set(b.platformsOff)]; }
        if (b.weights === null) delete prefs.weights;
        else if (b.weights && typeof b.weights === 'object') { const w = {}; for (const k of Object.keys(rank.RANK_W)) if (b.weights[k] != null) { const n = Number(b.weights[k]); if (!Number.isFinite(n) || n < 0 || n > 1) return { ok: false, status: 400, error: 'weights' }; w[k] = n; } if (!Object.values({ ...rank.RANK_W, ...w }).some((x) => x > 0)) return { ok: false, status: 400, error: 'weights' }; prefs.weights = { ...(prefs.weights || {}), ...w }; }
        if (b.mix && typeof b.mix === 'object') { const m = {}; for (const k of ['matched', 'related', 'discovery', 'test']) if (b.mix[k] != null) { const n = Number(b.mix[k]); if (!Number.isFinite(n)) return { ok: false, status: 400, error: 'mix' }; m[k] = Math.max(0, Math.min(1, n)); } const sum = Object.values({ ...rank.MIX, ...m }).reduce((a, c) => a + c, 0); if (sum > 0.95 && sum < 1.05) prefs.mix = m; }
        return { ok: true, body: () => prefs };
      });
    }
    if (u.pathname === '/api/reset' && req.method === 'POST') { // إعادة ضبط الخوارزمية (مع نسخة احتياطية)
      if (!canSettings) return send(res, 403, { error: 'vote key' });
      return withLock(async () => {
        const key = await makeBackup(); if (!key) return send(res, 503, { ok: false, error: 'backup', persisted: false });
        return txLocked(res, ['feedback', 'signals', 'prefs', 'backups'], () => {
          const after = indexBackup(key);
          feedback = { votes: [] }; signals = { items: [] }; prefs = { priority: {}, mode: 'none', blocked: [], excludedTopics: [] };
          return { ok: true, body: { ok: true, backup: key, persisted: true }, after };
        });
      });
    }
    // ---- بياناتي: تصدير، نسخ احتياطية، استرجاع، حذف (F-15 / F-23) — جلسة المالك فقط ----
    if (u.pathname === '/api/backups') return !canSettings ? send(res, 403, { error: 'auth' }) : send(res, 200, { list: backups.list.slice().reverse() });
    if (u.pathname === '/api/export') {
      if (!canSettings) return send(res, 403, { error: 'auth' });
      const body = JSON.stringify({ app: 'rilzat', exportedAt: new Date().toISOString(), feedback, signals, prefs, domains: udomains, social: usocial, saved: usaved, backups: backups.list }, null, 1);
      return send(res, 200, body, 'application/json; charset=utf-8', { 'content-disposition': `attachment; filename="rilzat-export-${new Date().toISOString().slice(0, 10)}.json"` });
    }
    if (u.pathname === '/api/restore' && req.method === 'POST') {
      if (!canSettings) return send(res, 403, { error: 'auth' });
      const b = await readBody(req); if (!b || typeof b.key !== 'string' || !backups.list.some((x) => x.key === b.key)) return send(res, 404, { error: 'backup' });
      return withLock(async () => {
        let data; try { data = await store.load(b.key, null); } catch { return send(res, 503, { ok: false, error: 'store', persisted: false }); }
        const v = BK.validate(data, { modes: rank.MODES, codeOk: validDomainCode }); if (!v.ok) return send(res, 422, { ok: false, error: 'backup-invalid', reason: v.error });
        const cur = await makeBackup(); if (!cur) return send(res, 503, { ok: false, error: 'backup', persisted: false }); // الاسترجاع نفسو قابل للرجوع
        return txLocked(res, ['feedback', 'signals', 'prefs', 'backups'], () => {
          const after = indexBackup(cur);
          feedback = v.feedback; signals = v.signals; prefs = v.prefs;
          return { ok: true, body: { ok: true, restored: b.key, backupOfCurrent: cur, votes: feedback.votes.length, persisted: true }, after };
        });
      });
    }
    if (u.pathname === '/api/forget' && req.method === 'POST') { // حذف فعلي لذاكرة التعلم (تصويتات، إشارات، تفضيلات، النسخ، السجل)
      if (!canSettings) return send(res, 403, { error: 'auth' });
      const b = await readBody(req); if (!b || b.confirm !== 'احذف') return send(res, 400, { error: 'confirm' });
      return withLock(async () => {
        const old = backups.list.map((x) => x.key);
        return txLocked(res, ['feedback', 'signals', 'prefs', 'backups'], () => {
          feedback = { votes: [] }; signals = { items: [] }; prefs = { priority: {}, mode: 'none', blocked: [], excludedTopics: [] }; backups = { list: [] };
          return { ok: true, body: { ok: true, deleted: { backups: old.length }, persisted: true }, after: () => { for (const k of old) store.del(k).catch(() => {}); try { fs.writeFileSync(FEEDBACK_LOG, ''); } catch {} } };
        });
      });
    }
    if (u.pathname === '/api/domains') {
      if (req.method !== 'POST') {
        if (!canSettings) return send(res, 403, { error: 'auth' });
        const managed = D.all(DOMAINS, udomains).map((x) => { const e = udomains.list.find((d) => d.code === x.code); const src = D.sources(DOMAINS, udomains, x.code, accounts, baseOf) || []; return { code: x.code, name: x.name, core: x.core, archived: x.archived, paused: x.paused, status: e ? e.status : undefined, sources: src.filter((y) => y.status === 'active').length, muted: src.filter((y) => y.status === 'muted').length, removed: src.filter((y) => y.status === 'removed').length }; });
        return send(res, 200, { core: DOMAINS, managed, custom: udomains.list.map(({ videos, ...d }) => ({ ...d, videoCount: (videos || []).length, liveCount: cache.videos.filter((v) => v.domain === d.code).length })) });
      }
      if (!canSettings) return send(res, 403, { error: 'vote key' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'bad' });
      if (b.action === 'add' || b.action === 'refresh') {
        if (b.code && !validDomainCode(b.code)) return send(res, 400, { error: 'code' });
        const keywords = b.keywords ? cleanKeywords(b.keywords) : [];
        if (b.keywords && keywords == null) return send(res, 400, { error: 'keywords' });
        let code = null; let nm = null;
        return tx(res, ['domains'], () => {
          let d = udomains.list.find((x) => x.code === b.code || (b.name && x.name === String(b.name).trim()));
          if (d && (discovering.has(d.code) || d.status === 'searching')) return { ok: false, status: 409, error: 'busy' };
          if (d && (udomains.settings[d.code] || {}).archived) return { ok: false, status: 409, error: 'archived' };
          if (!d) {
            const name = String(b.name || '').trim().slice(0, 80); if (name.length < 2) return { ok: false, status: 400, error: 'name' };
            if (checkRules(name, 'video').hide) return { ok: false, status: 400, error: 'rules', extra: { message: 'المجال هذا يخالف القواعد (ربا/سياسة/وعود ربح…)' } };
            const c = b.code && DOMAINS.some(([x]) => x === b.code) ? b.code : 'u_' + Date.now().toString(36);
            d = { code: c, name: b.code ? domainName(b.code) : name, keywords, status: 'searching', channels: [], videos: [], paused: false, createdAt: new Date().toISOString() };
            udomains.list.push(d);
          } else { d.status = 'searching'; if (b.keywords) d.keywords = keywords; }
          code = d.code; nm = b.name || d.name;
          return { ok: true, http: 202, body: () => ({ ok: true, code, status: 'searching', persisted: true }), after: () => runDiscovery(code, nm) };
        });
      }
      if (b.action === 'reorder') return mutateDomains(res, () => D.reorder(DOMAINS, udomains, b.order));
      if (b.code && !validDomainCode(b.code)) return send(res, 400, { error: 'code' });
      if (b.action === 'edit') {
        const patch = {}; if (Object.prototype.hasOwnProperty.call(b, 'name')) patch.name = b.name; if (Object.prototype.hasOwnProperty.call(b, 'keywords')) patch.keywords = b.keywords;
        if (typeof patch.name === 'string' && checkRules(patch.name, 'video').hide) return send(res, 400, { error: 'rules', message: 'الاسم هذا يخالف القواعد (ربا/سياسة/وعود ربح…)' });
        return mutateDomains(res, () => D.edit(DOMAINS, udomains, b.code, patch));
      }
      if (b.action === 'archive' || b.action === 'restore') return mutateDomains(res, () => D.setArchived(DOMAINS, udomains, b.code, b.action === 'archive'));
      if (b.action === 'delete' && DOMAINS.some(([c]) => c === b.code)) return send(res, 400, { error: 'core', message: 'المجال الأساسي ما يتحذفش، أرشفو برك' });
      const d = udomains.list.find((x) => x.code === b.code); if (!d) return send(res, 404, { error: 'domain' });
      if (b.action === 'pause') return mutateDomains(res, () => { d.paused = true; return { ok: true }; });
      if (b.action === 'resume') return mutateDomains(res, () => { d.paused = false; return { ok: true }; });
      if (b.action === 'delete') {
        if (DOMAINS.some(([c]) => c === d.code)) return send(res, 400, { error: 'core', message: 'المجال الأساسي ما يتحذفش، أرشفو برك' });
        return mutateDomains(res, () => { discovering.delete(d.code); udomains.list = udomains.list.filter((x) => x !== d); D.prune(udomains, d.code); return { ok: true }; }, () => { cache.videos = cache.videos.filter((v) => v.domain !== d.code); });
      }
      if (b.action === 'removeSource') return mutateDomains(res, () => D.setSource(DOMAINS, udomains, b.code, b.channelId, 'remove', accounts, baseOf));
      return send(res, 400, { error: 'action' });
    }
    if (u.pathname === '/api/sources') {
      if (!canSettings) return send(res, 403, { error: 'auth' });
      if (req.method !== 'POST') {
        const code = u.searchParams.get('domain'); if (!validDomainCode(code)) return send(res, 400, { error: 'code' });
        const list = D.sources(DOMAINS, udomains, code, accounts, baseOf); if (!list) return send(res, 404, { error: 'domain' });
        const last = cache.channelLast || {};
        return send(res, 200, { domain: code, name: domainName(code), dormantDays: D.DORMANT_DAYS, sources: list.map((x) => ({ ...x, activity: D.dormancy(last[x.channelId]) })) });
      }
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'bad' });
      if (!validDomainCode(b.code)) return send(res, 400, { error: 'code' });
      if (b.action === 'trust') return mutateDomains(res, () => D.setTrust(DOMAINS, udomains, b.code, b.channelId, b.grade, accounts, baseOf));
      return mutateDomains(res, () => D.setSource(DOMAINS, udomains, b.code, b.channelId, b.action, accounts, baseOf));
    }
    if (u.pathname === '/api/lab' && req.method === 'POST') { // المختبر المالي ومختبر القرار: حساب برك، ما يتخزن والو وما يتسجلش في اللوغ
      if (!canSettings) return send(res, 403, { error: 'auth' });
      if (!guard.limit(req, 'lab', 60, 60e3)) return send(res, 429, { error: 'rate' });
      const b = await readBody(req, 8000); if (!b) return send(res, 400, { error: 'bad' });
      const r = b.kind === 'project' ? FIN.project(b) : b.kind === 'compare' ? FIN.compare(b) : b.kind === 'experiment' ? FIN.experiment(b) : { ok: false, error: 'kind' };
      return send(res, r.ok ? 200 : 400, r);
    }
    if (u.pathname === '/api/cost') { // لوحة التكلفة (F-22): السقف والصرف من العدّاد، والخدمات من config/services.json — قراءة برك
      if (!canSettings) return send(res, 403, { error: 'auth' });
      let svc = []; try { svc = JSON.parse(fs.readFileSync(path.join(__dirname, 'config', 'services.json'), 'utf8')).services || []; } catch {}
      return send(res, 200, { budget: await budget.status(), services: svc, note: 'السقف 0$ = ما يتصرف حتى دورو: أي نداء مدفوع يترفض قبل ما يتبعث. تبديل السقف قرار المالك برك (config/budget.json).' });
    }
    if (u.pathname === '/api/projects') { // ملفات المشاريع والأهداف (F-25/F-21): مطفية حتى يقرر المالك التخزين
      if (!PROJ.enabled) return send(res, 404, { error: 'disabled', reason: PROJ.reason });
      if (!canSettings) return send(res, 403, { error: 'auth' });
      const A = PROJ.adapter;
      if (req.method !== 'POST') return send(res, 200, { ...PJ.view(await A.load()), persistent: A.persistent, store: A.kind });
      if (!guard.limit(req, 'projects', 60, 60e3)) return send(res, 429, { error: 'rate' });
      const b = await readBody(req, 4000); if (!b) return send(res, 400, { error: 'bad' });
      return withLock(async () => {
        const r = PJ.apply(await A.load(), b); if (!r.ok) return send(res, r.error === 'full' ? 409 : 400, { ok: false, error: r.error });
        if ((await A.save(r.data)) === false) return send(res, 503, { ok: false, persisted: false });
        return send(res, 200, { ok: true, ...PJ.view(r.data), persistent: A.persistent, store: A.kind });
      });
    }
    if (u.pathname === '/api/report') return !canSettings ? send(res, 403, { error: 'auth' }) : send(res, 200, REP.weekly(feedback.votes, signals.items, { prefs, social: usocial, backups, domainNames: Object.fromEntries(allDomains()), valueByKey: valueLookup(), ...topicInputs() }, Date.now()));
    if (u.pathname === '/api/progress') return !canSettings ? send(res, 403, { error: 'auth' }) : send(res, 200, FIN.progress(feedback.votes, signals.items, Date.now()));
    if (u.pathname === '/api/social') {
      if (!canSettings) return send(res, 403, { error: 'auth' });
      if (req.method !== 'POST') return send(res, 200, { items: usocial.items.map((x) => ({ ...x, key: SO.idKey(x) })), platforms: SO.PLATFORMS, max: SO.MAX_ITEMS, verifiable: ['tiktok'], bot: { count: botSocial().length, feedAt: botRemoteAt } });
      if (!guard.limit(req, 'social', 30, 60e3)) return send(res, 429, { error: 'rate' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'bad' });
      const domainOk = (c) => D.isKnown(DOMAINS, udomains, c);
      const rulesOk = (t) => (checkRules(t || '', 'video').hide ? 'rules' : null);
      const body = (it) => ({ ok: true, persisted: true, item: it ? { ...it, key: SO.idKey(it) } : undefined });
      if (b.action === 'add') {
        const p = SO.parse(b.url); if (!p) { const why = SO.rejectReason(b.url); console.log('[social] rejected url:', why); return send(res, 400, { ok: false, error: 'url', reason: why, message: SO.REJECT_MSG[why] || SO.REJECT_MSG.format }); }
        const chk = await SO.verify(p, socialFetch); // الشبكة برّا القفل
        let added = null;
        return tx(res, ['social'], () => { const r = SO.add(usocial, p, b, domainOk, rulesOk); if (!r.ok) return r; SO.applyCheck(usocial, SO.idKey(r.item), chk); added = r.item; return { ok: true, body: () => body(added) }; });
      }
      if (typeof b.key !== 'string' || b.key.length > 80) return send(res, 400, { error: 'key' });
      if (b.action === 'edit') { let it = null; return tx(res, ['social'], () => { const r = SO.edit(usocial, b.key, b, domainOk, rulesOk); if (r.ok) it = r.item; return r.ok ? { ok: true, body: () => body(it) } : r; }); }
      if (b.action === 'delete') return tx(res, ['social'], () => SO.remove(usocial, b.key));
      if (b.action === 'recheck') {
        const cur = usocial.items.find((x) => SO.idKey(x) === b.key); if (!cur) return send(res, 404, { error: 'item' });
        const chk = await SO.verify(cur, socialFetch); let it = null;
        return tx(res, ['social'], () => { if (!SO.applyCheck(usocial, b.key, chk)) return { ok: false, status: 404, error: 'item' }; it = usocial.items.find((x) => SO.idKey(x) === b.key); return { ok: true, body: () => body(it) }; });
      }
      return send(res, 400, { error: 'action' });
    }
    if (u.pathname === '/api/saved') { // F-30: المحفوظات بين الأجهزة (المالك برك؛ ما تبان في حتى عرض عام)
      if (!canVote) return send(res, 403, { error: 'auth' });
      if (req.method !== 'POST') return send(res, 200, { items: usaved.items });
      if (!guard.limit(req, 'saved', 60, 60e3)) return send(res, 429, { error: 'rate' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'bad' });
      const done = (r) => (r.ok ? { ok: true, body: () => ({ ok: true, items: usaved.items, persisted: true }) } : r);
      if (b.op === 'add') return tx(res, ['saved'], () => done(SV.add(usaved, b.item)));
      if (b.op === 'remove') return tx(res, ['saved'], () => done(SV.remove(usaved, b.key)));
      if (b.op === 'merge') return tx(res, ['saved'], () => done(SV.merge(usaved, b.items)));
      return send(res, 400, { error: 'op' });
    }
    if (u.pathname === '/api/votes') return !canVote ? send(res, 403, { error: 'auth' }) : send(res, 200, Object.fromEntries(feedback.votes.map((v) => [v.key, v.vote])));
    if (u.pathname === '/api/refresh' && req.method === 'POST') { if (!canSettings) return send(res, 403, { error: 'key' }); if (!guard.limit(req, 'refresh', 3, 60e3)) return send(res, 429, { error: 'rate' }); await Promise.all([refreshVideos(), refreshNews()]); return send(res, 200, { ok: true }); }
    // v37 فتح فوري: لقطة عامة (زائر بلا مفتاح) من الفيد الحالي: ملف ثابت يتحفظ في الجهاز عبر service worker باش يبانو فيديوهات حقيقية حتى كي السيرفر راقد.
    // عامة برك: نفس /api/feed للزائر (بلا فيديوهات البوت TikTok/IG/FB ولا المفتاح ولا التصويتات ولا المجالات الخاصة)
    if (u.pathname === '/seed.json') {
      const videos = feed('videos', null, false, false).slice(0, SEED_VIDEOS).map((x) => ({ ...x, myVote: null }));
      const news = feed('news', null, false, false).slice(0, SEED_NEWS).map((x) => ({ ...x, myVote: null }));
      return send(res, 200, { v: 1, at: new Date().toISOString(), meta: { domains: DOMAINS.slice(), store: store.remote ? 'upstash' : 'local', videosAt: cache.videosAt, newsAt: cache.newsAt, liveComments: !!YT_KEY, features: { projects: !!PROJ.enabled }, votesNeedKey: auth.needed(), login: auth.loginEnabled(), authed: false, via: null }, videos, news }, 'application/json; charset=utf-8', { 'cache-control': 'no-cache' });
    }
    // static
    let p = path.normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p === '/' || p === '\\') p = '/index.html';
    const f = path.join(ROOT, 'public', p);
    if (!f.startsWith(path.join(ROOT, 'public'))) return send(res, 403, 'no', 'text/plain');
    fs.readFile(f, (err, data) => {
      if (err) return send(res, 404, 'not found', 'text/plain');
      const enc = pickEnc(res); const sb = staticBody(f, p, data, enc);
      // ملفات بنسخة (?v=38) ما تتبدلش أبدا: immutable. الصفحة وsw.js: يتراجعو كل مرة
      const cc = p === '/sw.js' || p === '/index.html' ? 'no-cache' : u.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400';
      send(res, 200, sb.body, MIME[path.extname(f)] || 'application/octet-stream', { 'cache-control': cc, vary: 'Accept-Encoding', ...(sb.enc ? { 'content-encoding': sb.enc } : {}) });
    });
  } catch (e) { if (e.code === 413) return send(res, 413, { error: 'too large' }); console.error(e); send(res, 500, { error: 'server' }); }
});

// اكتشاف مصادر المجال في الخلفية، ومن بعد نحدّثو الفيديوهات باش يوصل المحتوى للصفحة الرئيسية
// seam للاختبارات فقط: DISCOVER_FIXTURE (مع DISABLE_REFRESH) يعوّض البحث في يوتيوب بملف JSON محلي
// التحقق من روابط المنصات: مستضيف ثابت (TikTok oEmbed)، بلا تتبّع تحويلات، سقف حجم ووقت. seam للاختبارات: SOCIAL_FIXTURE (مع DISABLE_REFRESH)
async function socialFetch(url) {
  if (!url.startsWith('https://www.tiktok.com/oembed?url=')) throw new Error('host');
  if (process.env.DISABLE_REFRESH && process.env.SOCIAL_FIXTURE) { const fx = JSON.parse(fs.readFileSync(process.env.SOCIAL_FIXTURE, 'utf8')); const r = fx[url]; if (!r) throw new Error('fixture'); return r; }
  const r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (rilzat)' }, signal: AbortSignal.timeout(8000) });
  const t = (await r.text()).slice(0, 65536); let json = null; try { json = JSON.parse(t); } catch {}
  return { status: r.status, json };
}
const runDiscover = (name, kw) => (process.env.DISABLE_REFRESH && process.env.DISCOVER_FIXTURE
  ? Promise.resolve(JSON.parse(fs.readFileSync(process.env.DISCOVER_FIXTURE, 'utf8')))
  : discover(name, kw));
async function runDiscovery(code, name) {
  if (discovering.has(code)) return;
  discovering.add(code);
  const find = () => udomains.list.find((x) => x.code === code);
  const save = async () => { if (find()) { const ok = await saveDomains(); if (ok === false) console.error('[domain] save failed', code); } };
  try {
    const d0 = find(); if (!d0) return;
    let r = null; let err = null;
    try { r = await runDiscover(name, d0.keywords || []); } catch (e) { err = e; }
    // كل تعديل على المجالات + حفظو داخل نفس القفل تاع المعاملات (ما يتداخلش مع طلبات المالك)
    let found = 0; let paused = false;
    await withLock(async () => {
      const d = find(); if (!d) return; // تنحّى أثناء البحث
      if (err) { d.status = 'failed'; d.errors = [String(err.message || err)]; await save(); return; }
      const ok = (t) => !checkRules(t || '', 'video').hide;
      d.channels = r.accepted.filter((c) => ok(c.name)); d.videos = r.videos.filter((v) => ok(v.title)).map((v) => ({ id: v.id, title: v.title, channel: v.channel, channelId: v.channelId, duration: v.duration, published: v.published, views: v.views }));
      d.queries = r.queries; d.candidates = r.candidates; d.errors = r.errors; found = d.channels.length || d.videos.length; d.status = found ? 'loading' : 'empty'; d.updatedAt = r.at;
      paused = !!d.paused; if (paused) d.status = found ? 'done' : 'empty';
      await save();
    });
    if (!err && found && !paused) {
      let failed = false;
      if (!process.env.DISABLE_REFRESH) { try { await refreshVideos(); } catch (e) { console.error('refresh after discovery', e.message); failed = true; } }
      await withLock(async () => { const d = find(); if (!d) return; if (failed) { d.status = 'failed'; d.errors = [...(d.errors || []), 'refresh failed']; } else d.status = 'done'; await save(); });
    }
    const d = find(); if (d) console.log(`[domain] ${code} ${d.status} channels=${(d.channels || []).length} videos=${(d.videos || []).length}`);
  } finally { discovering.delete(code); }
}
async function refreshAll() { await Promise.allSettled([refreshVideos(), refreshNews()]); }
// فشل load (Upstash طايح) ما يوقّفش السيرفر: يبقى يقرا الأخبار/الفيديوهات، وكل كتابة ترجع 503 {persisted:false} حتى يتعاود التشغيل
loadState().catch((e) => console.error('[state] load failed, writes disabled (503):', e.code || '', e.message)).finally(() => server.listen(PORT, '0.0.0.0', () => {
  console.log(`ريلزات on http://localhost:${PORT}  (YouTube API key: ${YT_KEY ? 'yes' : 'no'})`);
  if (!process.env.DISABLE_REFRESH) { refreshAll(); setInterval(refreshAll, REFRESH_MIN * 60e3); }
  refreshBotFeed(); if (!process.env.DISABLE_REFRESH) setInterval(refreshBotFeed, 60 * 60e3); // فيديوهات البوت: كل ساعة // DISABLE_REFRESH=1 للاختبارات بلا شبكة
  fs.watch(path.join(ROOT, 'data'), (ev, f) => { if (f === 'social.json') social = readJSON('data/social.json', { items: [] }); if (f === 'social-bot.json') botFile = readJSON('data/social-bot.json', { items: [] }); if (f === 'seed.json') seed = readJSON('data/seed.json', seed); });
  fs.watch(path.join(ROOT, 'config'), () => { blocklist = readJSON('config/blocklist.json', blocklist); compiledRules = loadRules(blocklist, compiledRules); });
}));
