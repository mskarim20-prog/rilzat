'use strict';
const $ = (s, el = document) => el.querySelector(s);
const S = { tab: 'videos', domain: 'all', items: { videos: [], news: [] }, meta: null, idx: -1, player: null, ytReady: null, timers: [], cc: false, current: null };
const DOM_AR = {};
const PLAT = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };
const isArabic = (t) => /[\u0600-\u06FF]/.test(t || '');
const fmt = (n) => (n == null || isNaN(n) ? '—' : Number(n).toLocaleString('en-US'));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function ago(iso) {
  if (!iso) return '';
  const m = Math.round((Date.now() - Date.parse(iso)) / 6e4);
  if (m < 60) return `قبل ${Math.max(1, m)} دقيقة`;
  const h = Math.round(m / 60); if (h < 24) return `قبل ${h} ساعة`;
  const d = Math.round(h / 24); return d === 1 ? 'البارح' : `قبل ${d} أيام`;
}
const algiers = (iso) => iso ? new Date(iso).toLocaleString('ar-DZ', { timeZone: 'Africa/Algiers', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' (الجزائر)' : '';
const durTxt = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
const origUrl = (it) => it.platform === 'youtube' ? (it.short ? `https://www.youtube.com/shorts/${it.id}` : `https://www.youtube.com/watch?v=${it.id}`) : it.url;

async function api(p, opt) { const r = await fetch(p, opt); if (!r.ok) throw new Error(r.status); return r.json(); }

async function load() {
  S.meta = await api('/api/meta');
  S.meta.domains.forEach(([k, n]) => (DOM_AR[k] = n));
  const [v, n] = await Promise.all([api('/api/feed?tab=videos'), api('/api/feed?tab=news')]);
  S.items.videos = v; S.items.news = n;
  $('#updated').textContent = S.meta.videosAt ? 'محدّث ' + ago(S.meta.videosAt) : '';
  render();
}

function chips() {
  const items = S.items[S.tab];
  const counts = {}; items.forEach((i) => (counts[i.domain] = (counts[i.domain] || 0) + 1));
  const opts = [['all', 'الكل', items.length], ...S.meta.domains.map(([k, n]) => [k, n, counts[k] || 0]).filter((o) => o[2] > 0)];
  if (!opts.some((o) => o[0] === S.domain)) S.domain = 'all';
  $('#chips').innerHTML = opts.map(([k, n, c]) => `<button class="chip ${k === S.domain ? 'active' : ''}" data-d="${k}">${esc(n)} ${c}</button>`).join('');
}

function voteBtns(it) {
  return `<div class="votes" data-key="${esc(it.key)}">
    <button class="vote like ${it.myVote === 'like' ? 'on' : ''}" data-v="like">👍 عجبني</button>
    <button class="vote dislike ${it.myVote === 'dislike' ? 'on' : ''}" data-v="dislike">👎 ماعجبنيش</button></div>`;
}
function labels(it) { return (it.labels || []).map((l) => `<div class="label">⚠ ${esc(l.text)}</div>`).join(''); }

function videoCard(it, i) {
  const yt = it.platform === 'youtube';
  const thumb = yt ? `https://i.ytimg.com/vi/${it.id}/hqdefault.jpg` : '';
  const st = it.stats || {};
  return `<article class="card">
    <button class="thumb ${it.short ? 'short' : ''}" data-i="${i}" aria-label="شغّل">
      ${thumb ? `<img loading="lazy" src="${thumb}" alt="">` : `<div style="height:100%;display:grid;place-items:center;color:#fff">${PLAT[it.platform] || ''}</div>`}
      <span class="play">▶</span><span class="badge">${PLAT[it.platform] || ''} · ${esc(DOM_AR[it.domain] || '')}</span>
      ${it.duration ? `<span class="dur">${durTxt(it.duration)}</span>` : ''}
    </button>
    <div class="body">
      <a class="title" dir="auto" href="${esc(origUrl(it))}" target="_blank" rel="noopener">${esc(it.title)}</a>
      <div class="meta">${esc(it.channel || it.account || '')} · ${ago(it.published)}${it.curated ? ' · مراجَع' : ''}</div>
      ${yt ? `<div class="stats">👁 ${fmt(st.views)} · 👍 ${fmt(st.likes)} · 💬 ${fmt(st.comments)} <span class="muted">(${st.asOf ? 'تحديث ' + algiers(st.asOf) : ''})</span></div>` : '<div class="stats">اللايكات والتعليقات في التطبيق الأصلي</div>'}
      ${labels(it)}
      ${it.why ? `<div class="why">علاش يفيدك: ${esc(it.why)}</div>` : ''}
      <div class="reason">${esc(it.reason || '')}</div>
      ${voteBtns(it)}
    </div></article>`;
}
function newsCard(it) {
  return `<article class="card"><div class="body">
    <div class="meta">${esc(it.source)} · ${esc(DOM_AR[it.domain] || '')} · ${ago(it.published)}</div>
    <a class="title" dir="auto" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a>
    ${labels(it)}
    ${it.why ? `<div class="why">علاش يهمك: ${esc(it.why)}</div>` : ''}
    <div class="reason">${esc(it.reason || '')}${it.via ? ' · عبر ' + esc(it.via) : ''}</div>
    ${voteBtns(it)}
  </div></article>`;
}
function visible() { return S.items[S.tab].filter((i) => S.domain === 'all' || i.domain === S.domain); }
function render() {
  chips();
  $('#cnt-videos').textContent = S.items.videos.length; $('#cnt-news').textContent = S.items.news.length;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === S.tab));
  const list = visible();
  $('#list').innerHTML = list.length ? list.map((it, i) => (S.tab === 'videos' ? videoCard(it, i) : newsCard(it))).join('') : '<div class="empty">ما كاين والو هنا دركا.</div>';
  $('#note').innerHTML = S.tab === 'videos'
    ? `الأرقام من يوتيوب (${S.meta.liveComments ? 'مباشرة بالـAPI' : 'RSS + لقطة yt-dlp، ماشي لحظية'}). التعليقات المباشرة ${S.meta.liveComments ? 'خدامة' : 'تحتاج مفتاح YouTube API'}. تيك توك وإنستغرام وفايسبوك: يتشغلو بالـplayer الرسمي تاعهم، والتعليقات في التطبيق الأصلي. اضغط مطول على الفيديو باش يتسرع 2x.`
    : `الأخبار من Google News وقائمة مراجعة، آخر ${'3'} أيام، بلا سياسة. الضغط على العنوان يفتح المصدر الأصلي.`;
}

// ---------- votes ----------
document.addEventListener('click', async (e) => {
  const b = e.target.closest('.vote'); if (!b) return;
  const box = b.closest('.votes'); const key = box.dataset.key;
  const all = [...S.items.videos, ...S.items.news]; const it = all.find((x) => x.key === key);
  const vote = it && it.myVote === b.dataset.v ? 'clear' : b.dataset.v;
  try {
    await api('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json', 'x-vote-key': voteKey() || '' }, body: JSON.stringify({ key, vote }) });
    if (it) it.myVote = vote === 'clear' ? null : vote;
    document.querySelectorAll(`.votes[data-key="${CSS.escape(key)}"] .vote`).forEach((x) => x.classList.toggle('on', x.dataset.v === (it && it.myVote)));
    toast(vote === 'like' ? 'مليح، نجيبلك كيفه أكثر' : vote === 'dislike' ? 'مفهوم، ما نزيدش نجيبلك كيفه' : 'تنحى التصويت');
    if (vote === 'dislike') setTimeout(load, 600);
  } catch (err) { if (String(err.message) === '403') { localStorage.removeItem('voteKey'); toast('مفتاح التصويت غالط'); } else toast('ما تسجلش، عاود'); }
});
// مفتاح التصويت: رابط خاص ?k=... يتخزن مرة وحدة في الجهاز (localStorage) ويتنحى من الرابط؛ وإلا نسقسيو عند أول تصويت
(() => { try { const u = new URL(location.href); const k = u.searchParams.get('k'); if (k) { localStorage.setItem('voteKey', k); u.searchParams.delete('k'); history.replaceState(null, '', u.pathname + u.search + u.hash); } } catch {} })();
function voteKey() { if (!S.meta || !S.meta.votesNeedKey) return undefined; let k = localStorage.getItem('voteKey'); if (!k) { k = (prompt('دخّل مفتاح التصويت (مرة وحدة برك):') || '').trim(); if (k) localStorage.setItem('voteKey', k); } return k; }
function toast(t) { let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#fff;color:#000;padding:8px 14px;border-radius:999px;z-index:50;font-size:14px'; document.body.appendChild(el); } el.textContent = t; el.style.display = 'block'; clearTimeout(el._t); el._t = setTimeout(() => (el.style.display = 'none'), 1800); }

// ---------- tabs / chips ----------
document.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (!b) return; S.tab = b.dataset.tab; render(); window.scrollTo(0, 0); });
$('#chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; S.domain = b.dataset.d; render(); });
$('#list').addEventListener('click', (e) => { const t = e.target.closest('.thumb'); if (t) openPlayer(+t.dataset.i); });

// ---------- YouTube IFrame API ----------
function ytApi() {
  if (S.ytReady) return S.ytReady;
  S.ytReady = new Promise((res) => { window.onYouTubeIframeAPIReady = () => res(window.YT); const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); });
  return S.ytReady;
}
function applyArabic() {
  const p = S.player; if (!p || !S.cc) return;
  try {
    p.loadModule && p.loadModule('captions');
    const list = p.getOption('captions', 'tracklist') || [];
    const cur = p.getOption('captions', 'track') || {};
    if ((cur.languageCode || '').startsWith('ar') || (cur.translationLanguage && cur.translationLanguage.languageCode === 'ar')) return;
    const ar = list.find((t) => (t.languageCode || '').startsWith('ar'));
    if (ar) return p.setOption('captions', 'track', ar);
    const base = list.find((t) => t.kind !== 'asr') || list[0] || (cur.languageCode ? cur : null);
    if (!base) return;
    p.setOption('captions', 'track', { ...base, translationLanguage: { languageCode: 'ar', languageName: 'العربية' } });
    // أول تشغيل في الـplayer أحياناً يرفض الترجمة: نعاود نحمّل الفيديو مرة وحدة من نفس الثانية
    setTimeout(() => {
      const now = p.getOption('captions', 'track') || {};
      const id = S.current && S.current.id;
      if (S.cc && id && !(now.translationLanguage && now.translationLanguage.languageCode === 'ar') && S._ccReload !== id) {
        S._ccReload = id; p.loadVideoById({ videoId: id, startSeconds: Math.max(0, (p.getCurrentTime() || 0) - 0.5) });
      }
    }, 1200);
  } catch (e) { /* بعض الفيديوهات ما فيهاش ترجمة */ }
}
function ccRetry() { [400, 1500, 3500, 7000].forEach((t) => setTimeout(applyArabic, t)); }
function setCC(on) {
  S.cc = on; $('#cc').checked = on;
  const p = S.player; if (!p) return;
  try { if (on) { p.loadModule('captions'); ccRetry(); } else { p.setOption('captions', 'track', {}); p.unloadModule('captions'); } } catch {}
}
$('#cc').addEventListener('change', (e) => setCC(e.target.checked));

function clearTimers() { S.timers.forEach(clearInterval); S.timers = []; }
async function openPlayer(i) {
  const list = visible(); const it = list[i]; if (!it) return;
  S.idx = i; S.current = it; clearTimers();
  $('#player').classList.remove('hidden'); document.body.style.overflow = 'hidden';
  $('#p-title').textContent = it.title; $('#p-title').href = origUrl(it);
  $('#p-why').textContent = it.why ? 'علاش يفيدك: ' + it.why : '';
  $('#p-votes').outerHTML = voteBtns(it).replace('class="votes"', 'class="votes" id="p-votes"');
  const stage = $('#p-stage'); stage.classList.toggle('short', !!it.short || it.platform !== 'youtube'); stage.classList.toggle('social', it.platform !== 'youtube');
  $('#speed').classList.add('hidden');
  const embed = $('#embed');
  if (it.platform === 'youtube') {
    embed.classList.add('hidden'); embed.src = 'about:blank'; $('#yt').classList.remove('hidden'); $('#cc-wrap').classList.remove('hidden');
    S.cc = !isArabic(it.title); $('#cc').checked = S.cc;
    const YT = await ytApi();
    if (S.player && S.player.loadVideoById) { S.player.loadVideoById(it.id); setTimeout(() => setCC(S.cc), 800); }
    else {
      S.player = new YT.Player('yt', {
        videoId: it.id, host: 'https://www.youtube.com',
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, hl: 'ar', cc_lang_pref: 'ar', cc_load_policy: S.cc ? 1 : 0, origin: location.origin },
        events: { onReady: (e) => { e.target.playVideo(); setCC(S.cc); }, onApiChange: () => applyArabic(), onStateChange: (e) => { if (e.data === 1) ccRetry(); } },
      });
    }
    refreshStats(it); S.timers.push(setInterval(() => refreshStats(it), 60000));
    loadComments(it); S.timers.push(setInterval(() => loadComments(it), 30000));
  } else {
    if (S.player && S.player.stopVideo) S.player.stopVideo();
    $('#yt').classList.add('hidden'); $('#cc-wrap').classList.add('hidden'); embed.classList.remove('hidden');
    embed.src = socialEmbed(it);
    $('#p-stats').textContent = '';
    $('#p-comments').innerHTML = `${PLAT[it.platform]} ما يعطيش التعليقات واللايكات لتطبيقات برا. <a href="${esc(it.url)}" target="_blank" rel="noopener">شوفهم في ${PLAT[it.platform]}</a>`;
  }
}
function socialEmbed(it) {
  const u = it.url;
  if (it.platform === 'tiktok') { const m = u.match(/video\/(\d+)/); return m ? `https://www.tiktok.com/embed/v2/${m[1]}` : u; }
  if (it.platform === 'instagram') { const m = u.match(/instagram\.com\/(p|reel|tv)\/([\w-]+)/); return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed/` : u; }
  if (it.platform === 'facebook') return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u)}&show_text=false`;
  return u;
}
async function refreshStats(it) {
  try { const s = await api('/api/stats?id=' + encodeURIComponent(it.id)); $('#p-stats').textContent = `👁 ${fmt(s.views)} · 👍 ${fmt(s.likes)} · 💬 ${fmt(s.comments)} · ${s.asOf ? algiers(s.asOf) : ''}`; } catch {}
}
async function loadComments(it) {
  try {
    const c = await api('/api/comments?id=' + encodeURIComponent(it.id));
    if (!c.available) { $('#p-comments').innerHTML = `${esc(c.reason)} <a href="${esc(origUrl(it))}" target="_blank" rel="noopener">شوف التعليقات في يوتيوب</a>`; clearTimers(); S.timers.push(setInterval(() => refreshStats(it), 60000)); return; }
    $('#p-comments').innerHTML = c.comments.length ? c.comments.map((x) => `<div class="cmt"><b>${esc(x.author)}</b> · <span class="muted">${ago(x.published)} · 👍 ${fmt(x.likes)}</span><div>${esc(x.text)}</div></div>`).join('') + `<div class="muted">تتحدث كل 30 ثانية</div>` : 'ما كاين حتى تعليق.';
  } catch { $('#p-comments').textContent = 'ما قدرتش نجيب التعليقات دركا.'; }
}
function closePlayer() {
  clearTimers(); $('#player').classList.add('hidden'); document.body.style.overflow = '';
  try { S.player && S.player.stopVideo(); } catch {}
  $('#embed').src = 'about:blank';
}
$('#p-close').addEventListener('click', closePlayer);
$('#p-next').addEventListener('click', () => openPlayer(Math.min(visible().length - 1, S.idx + 1)));
$('#p-prev').addEventListener('click', () => openPlayer(Math.max(0, S.idx - 1)));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePlayer(); });

// ---------- ضغط مطول = 2x ----------
(() => {
  const hold = $('#hold'), badge = $('#speed');
  let timer = null, held = false, down = false;
  const start = (e) => {
    if (e.button && e.button !== 0) return;
    down = true; held = false; clearTimeout(timer);
    timer = setTimeout(() => { if (!down || !S.player) return; held = true; try { S.player.setPlaybackRate(2); S.player.playVideo(); } catch {} badge.classList.remove('hidden'); if (navigator.vibrate) navigator.vibrate(15); }, 300);
  };
  const end = () => {
    if (!down) return; down = false; clearTimeout(timer);
    if (held) { held = false; try { S.player.setPlaybackRate(1); } catch {} badge.classList.add('hidden'); return; }
    // ضغطة قصيرة: تشغيل/توقيف
    try { const st = S.player.getPlayerState(); st === 1 ? S.player.pauseVideo() : S.player.playVideo(); } catch {}
  };
  const cancel = () => { if (!down) return; down = false; clearTimeout(timer); if (held) { held = false; try { S.player.setPlaybackRate(1); } catch {} badge.classList.add('hidden'); } };
  hold.addEventListener('pointerdown', start);
  hold.addEventListener('pointerup', end);
  hold.addEventListener('pointercancel', cancel);
  hold.addEventListener('pointerleave', cancel);
  hold.addEventListener('contextmenu', (e) => e.preventDefault());
  hold.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  hold.addEventListener('selectstart', (e) => e.preventDefault());
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
load().catch((e) => { $('#list').innerHTML = `<div class="empty">مشكل في التحميل: ${esc(e.message)}</div>`; });
setInterval(() => load().catch(() => {}), 10 * 60e3);
