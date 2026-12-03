// ريلزات — سيرفر صغير بلا مكتبات خارجية (Node 18+)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const rank = require('./lib/rank');
const kv = require('./lib/kv');
const auth = require('./lib/auth');
const guard = require('./lib/guard');
const budget = require('./lib/budget');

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
// تخزين دائم: Upstash Redis (lib/kv.js) + ملفات STATE_DIR احتياطيا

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
let blocklist = readJSON('config/blocklist.json', { hide: {}, label: {}, excludeIds: [] });
let cache = stateRead('cache.json', { videos: [], news: [], videosAt: null, newsAt: null, errors: [] });
let feedback = stateRead('feedback.json', { votes: [] });
// إشارات ضمنية (وقت المشاهدة، تفويت، إكمال): آخر إشارة لكل عنصر، وزنها خفيف في الترتيب
let signals = stateRead('signals.json', { items: [] });
const SIG_MAX = 3000;
// نحمّلو من Redis قبل ما نفتحو السيرفر (التصويتات + أسباب عدم الإعجاب + الإشارات)
// المفاتيح متوافقة مع محرك V2 في dev (lib/store.js): <prefix>feedback و <prefix>signals، كل واحد JSON نص
async function loadState() {
  if (!kv.enabled) { console.log('[store] file only (STATE_DIR)'); return; }
  try {
    const [fb, sg] = await kv.pipeline([['GET', kv.k('feedback')], ['GET', kv.k('signals')]]);
    if (fb) { const j = JSON.parse(fb); if (j && Array.isArray(j.votes)) feedback = j; }
    if (sg) { const j = JSON.parse(sg); if (j && Array.isArray(j.items)) signals = j; }
    console.log(`[store] upstash prefix=${kv.PREFIX}: votes ${feedback.votes.length}, signals ${signals.items.length}`);
  } catch (e) { console.error('[store] upstash load failed, using files:', e.message); }
}
const saveFeedback = () => { stateWrite('feedback.json', feedback); return kv.write(['SET', kv.k('feedback'), JSON.stringify(feedback)]); };
function saveSignal(rec) {
  // آخر إشارة من كل نوع لكل فيديو (watch/skip/complete يتبدلو بيناتهم)؛ unsave ينحّي save (نفس منطق V2 في dev)
  const VIEW = ['watch', 'skip', 'complete'];
  signals.items = signals.items.filter((x) => !(x.key === rec.key && (x.type === rec.type || (VIEW.includes(x.type) && VIEW.includes(rec.type)) || (rec.type === 'unsave' && x.type === 'save'))));
  if (rec.type !== 'unsave') signals.items.push(rec);
  signals.items = signals.items.slice(-SIG_MAX);
  stateWrite('signals.json', signals);
  return kv.write(['SET', kv.k('signals'), JSON.stringify(signals)]);
}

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
  for (const [cat, words] of Object.entries(blocklist.hide || {})) {
    if (kind === 'news' && VIDEO_ONLY.has(cat)) continue;
    if (words.some((w) => t.includes(lc(w)))) return { hide: cat };
  }
  if (kind === 'video' && blocklist.hideHashtagOnlyTitles && /^\s*(#\S+\s*)+$/.test(text)) return { hide: 'hashtag_only' };
  const labels = [];
  for (const [cat, v] of Object.entries(blocklist.label || {})) if (v.words.some((w) => t.includes(lc(w)))) labels.push({ cat, text: v.text });
  return { labels };
}
const primaryDomain = {};
for (const a of accounts) if (a.platform === 'youtube' && !primaryDomain[a.channelId]) primaryDomain[a.channelId] = a.domain;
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
  const chans = [...new Set(accounts.filter((a) => a.platform === 'youtube').map((a) => a.channelId))];
  const res = await pool(chans, 6, fetchChannel);
  const errors = [];
  const since = Date.now() - VIDEO_DAYS * 864e5;
  const byId = new Map();
  res.forEach((r, i) => {
    if (!Array.isArray(r)) { errors.push(`${chans[i]}: ${r && r.error}`); return; }
    for (const v of r) if (Date.parse(v.published) >= since) byId.set(v.id, { ...v, domain: primaryDomain[v.channelId] });
  });
  const list = [];
  for (const s of seed.videos) { // المختارة يدويا: نحدثو الأرقام من RSS بلا ما نمسحو التعليقات
    const live = byId.get(s.id);
    const stats = live ? { ...s.stats, views: live.stats.views ?? s.stats.views, likes: live.stats.likes ?? s.stats.likes, asOf: live.stats.asOf, source: 'rss + yt-dlp' } : s.stats;
    list.push({ ...s, stats, short: live ? live.short : s.short });
    byId.delete(s.id);
  }
  for (const v of byId.values()) {
    const r = checkRules(v.title + ' ' + v.description, 'video', v.id);
    if (r.hide) continue;
    list.push({ ...v, labels: r.labels, curated: false });
  }
  for (const v of list) { if (!v.labels) v.labels = checkRules(v.title, 'video').labels || []; }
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
  const list = seed.news.map((n) => ({ ...n, labels: checkRules(n.title, 'news').labels || [] }));
  res.forEach((r, i) => {
    if (!Array.isArray(r)) { errors.push(`${jobs[i][0]}/${jobs[i][2]}: ${r && r.error}`); return; }
    for (const n of r) {
      if (Date.parse(n.published) < since) continue;
      const key = norm(n.title);
      if (seenT.has(key)) continue;
      const rr = checkRules(n.title + ' ' + n.source, 'news');
      if (rr.hide) continue;
      per[n.domain] = (per[n.domain] || 0) + 1;
      if (per[n.domain] > 8) continue;
      seenT.add(key);
      list.push({ ...n, labels: rr.labels });
    }
  });
  cache.news = list; cache.newsAt = new Date().toISOString(); cache.newsErrors = errors;
  stateWrite('cache.json', cache);
  console.log(`[news] ${list.length} (errors ${errors.length})`);
}

// ---------- API ----------
const itemKey = (it) => (it.platform ? `${it.platform}:${it.id || it.url}` : `news:${it.url}`);
function feed(tab, domain) {
  let items;
  if (tab === 'news') items = cache.news.map((n) => ({ ...n, kind: 'news', key: itemKey(n) }));
  else {
    const soc = (social.items || []).map((s) => ({ ...s, kind: 'video', id: s.url, key: `${s.platform}:${s.url}`, labels: checkRules(s.title || '', 'video').labels || [] }));
    items = [...cache.videos.map((v) => ({ ...v, kind: 'video', key: itemKey(v) })), ...soc];
  }
  if (domain && domain !== 'all') items = items.filter((i) => i.domain === domain);
  return rank.rankItems(items, feedback.votes, { now: Date.now(), signals: signals.items }); // signals: مخزنين، الترتيب V2 يستعملهم
}
let SEC = {};
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(code, { ...SEC, 'content-type': type, 'cache-control': 'no-store', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  SEC = guard.headers(req);
  try {
    if (u.pathname === '/healthz') return send(res, 200, { ok: true, store: kv.enabled ? 'upstash' : 'file' });
    const isPost = req.method === 'POST';
    if (isPost && !guard.sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (isPost && u.pathname.startsWith('/api/') && !guard.limit(req, 'w', 240, 60e3)) return send(res, 429, { error: 'rate' });
    const me = auth.who(req, u); // 'session' | 'key' | ''
    const allowed = !auth.needed() || !!me;
    if (u.pathname === '/api/login' && isPost) {
      if (!auth.loginEnabled()) return send(res, 404, { error: 'login off' });
      if (!guard.limit(req, 'login', 8, 15 * 60e3)) return send(res, 429, { error: 'rate' });
      const b = await guard.readJSON(req, 1000);
      if (!b || !auth.checkPassword(b.password)) { await new Promise((r) => setTimeout(r, 400)); return send(res, 401, { error: 'password' }); }
      return send(res, 200, { ok: true }, undefined, { 'set-cookie': auth.setCookie(auth.makeSession()) });
    }
    if (u.pathname === '/api/logout' && isPost) return send(res, 200, { ok: true }, undefined, { 'set-cookie': auth.clearCookie() });
    if (u.pathname === '/api/me') return send(res, 200, { authed: !!me, via: me || null, login: auth.loginEnabled(), store: kv.enabled ? 'upstash' : 'file' });
    if (u.pathname === '/api/budget') { if (!me) return send(res, 403, { error: 'auth' }); return send(res, 200, await budget.status()); }
    if (u.pathname === '/api/meta') return send(res, 200, { domains: DOMAINS, videosAt: cache.videosAt, newsAt: cache.newsAt, liveComments: !!YT_KEY, votesNeedKey: auth.needed(), login: auth.loginEnabled(), authed: !!me, counts: { videos: cache.videos.length + (social.items || []).length, news: cache.news.length } });
    if (u.pathname === '/api/feed') { const out = feed(u.searchParams.get('tab') || 'videos', u.searchParams.get('domain')); return send(res, 200, allowed ? out : out.map((x) => ({ ...x, myVote: null }))); }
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
      if (!allowed) return send(res, 403, { error: 'vote key' });
      const b = await guard.readJSON(req, 2000);
      if (!b || !['like', 'dislike', 'clear'].includes(b.vote) || typeof b.key !== 'string' || !b.key || b.key.length > 600) return send(res, 400, { error: 'bad' });
      const all = [...cache.videos.map((v) => ({ ...v, kind: 'video', key: itemKey(v) })), ...cache.news.map((n) => ({ ...n, kind: 'news', key: itemKey(n) })), ...(social.items || []).map((s) => ({ ...s, kind: 'video', key: `${s.platform}:${s.url}` }))];
      const it = all.find((x) => x.key === b.key);
      feedback.votes = feedback.votes.filter((v) => v.key !== b.key);
      if (b.vote !== 'clear' && it) {
        const REASONS = ['topic', 'shallow', 'known', 'creator', 'long', 'unreliable', 'dup', 'goals', 'block_account'];
        const rec = { key: b.key, vote: b.vote, ts: Date.now(), ...(b.vote === 'dislike' && REASONS.includes(b.reason) ? { reason: b.reason } : {}), kind: it.kind, domain: it.domain, channel: it.channelId || it.account || it.source, channelName: it.channel || it.account || it.source, short: !!it.short, title: it.title, tokens: rank.tokens(it.title) };
        feedback.votes.push(rec);
        try { fs.appendFileSync(FEEDBACK_LOG, JSON.stringify({ ...rec, at: new Date().toISOString() }) + '\n'); } catch {}
      }
      if (feedback.votes.length > 3000) feedback.votes = feedback.votes.slice(-3000);
      await saveFeedback();
      return send(res, 200, { ok: true, votes: feedback.votes.length });
    }
    if (u.pathname === '/api/signal' && req.method === 'POST') {
      if (!allowed) return send(res, 403, { error: 'vote key' });
      const b = await guard.readJSON(req, 2000);
      if (!b || !['watch', 'skip', 'complete', 'rewatch', 'save', 'unsave', 'share', 'search'].includes(b.type) || typeof b.key !== 'string' || !b.key || b.key.length > 600) return send(res, 400, { error: 'bad' });
      const it = cache.videos.map((v) => ({ ...v, key: itemKey(v) })).find((x) => x.key === b.key) || (social.items || []).map((s) => ({ ...s, key: `${s.platform}:${s.url}` })).find((x) => x.key === b.key);
      if (!it) return send(res, 200, { ok: false, reason: 'unknown item' });
      const rec = { key: b.key, type: b.type, ms: Math.max(0, Math.min(36e5, +b.ms || 0)), pct: Math.max(0, Math.min(1, +b.pct || 0)), ts: Date.now(), kind: 'video', domain: it.domain, channel: it.channelId || it.account, short: !!it.short, tokens: rank.tokens(it.title) };
      await saveSignal(rec);
      try { fs.appendFileSync(FEEDBACK_LOG, JSON.stringify({ ...rec, signal: true, at: new Date().toISOString() }) + '\n'); } catch {}
      return send(res, 200, { ok: true });
    }
    if (u.pathname === '/api/votes') if (!allowed) return send(res, 403, { error: 'auth' }); else return send(res, 200, Object.fromEntries(feedback.votes.map((v) => [v.key, v.vote])));
    if (u.pathname === '/api/refresh' && req.method === 'POST') { if (!allowed) return send(res, 403, { error: 'key' }); if (!guard.limit(req, 'refresh', 3, 60e3)) return send(res, 429, { error: 'rate' }); await Promise.all([refreshVideos(), refreshNews()]); return send(res, 200, { ok: true }); }
    // static
    let p = path.normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p === '/' || p === '\\') p = '/index.html';
    const f = path.join(ROOT, 'public', p);
    if (!f.startsWith(path.join(ROOT, 'public'))) return send(res, 403, 'no', 'text/plain');
    fs.readFile(f, (err, data) => {
      if (err) return send(res, 404, 'not found', 'text/plain');
      send(res, 200, data, MIME[path.extname(f)] || 'application/octet-stream', { 'cache-control': p === '/sw.js' ? 'no-cache' : 'public, max-age=300' });
    });
  } catch (e) { if (e.code === 413) return send(res, 413, { error: 'too large' }); console.error(e); send(res, 500, { error: 'server' }); }
});

async function refreshAll() { await Promise.allSettled([refreshVideos(), refreshNews()]); }
loadState().finally(() => server.listen(PORT, '0.0.0.0', () => {
  console.log(`ريلزات on http://localhost:${PORT}  (YouTube API key: ${YT_KEY ? 'yes' : 'no'})`);
  refreshAll();
  setInterval(refreshAll, REFRESH_MIN * 60e3);
  fs.watch(path.join(ROOT, 'data'), (ev, f) => { if (f === 'social.json') social = readJSON('data/social.json', { items: [] }); if (f === 'seed.json') seed = readJSON('data/seed.json', seed); });
  fs.watch(path.join(ROOT, 'config'), () => { blocklist = readJSON('config/blocklist.json', blocklist); });
}));
