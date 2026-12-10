'use strict';
// v31: وزن الصور عند الفتح، ترتيب الشاشة الأولى، فيديوهات ما تتشغلش، جمل «ليش جبتلي هذا؟» العامة
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const rank = require('../lib/rank');

test('images: no poster loads at render; loadNear hydrates and loads posters only for the current card −1/+2 (v34; v31 was ±3 + first 4 eager)', () => {
  assert.ok(app.includes('data-src="${thumb}"') && !app.includes('${i < 4 ?'), 'no eager posters in markup');
  assert.match(app, /function loadNear\(c\)[\s\S]*?Math\.max\(0, c - HYD_BACK\); i <= c \+ HYD_AHEAD/);
  assert.ok(app.includes('const HYD_BACK = 1, HYD_AHEAD = 2'));
  assert.ok(app.includes("img.thumb[data-src]") && app.includes('bg.style.backgroundImage'));
  // called on scroll, on activation, after render and after the list refresh
  assert.ok(app.includes('const c = Math.round(f.scrollTop / (f.clientHeight || 1)); if (c !== nearC) { nearC = c; loadNear(c); }')); // v38: غير كي تتبدل البطاقة assert.ok(app.includes('const el = slideEl(i); loadNear(i);'));
  assert.ok(app.includes('loadNear(target);')); assert.ok(app.includes('loadNear(S.idx); preloadNext();'));
  assert.ok(!/class="bg" style="background-image:url\('\$\{thumb\}'\)"><img/.test(app), 'old eager markup gone');
});

const NOW = Date.parse('2026-12-04T10:00:00Z');
const W = Array.from({ length: 400 }, (_, i) => 'كلمة' + String.fromCharCode(0x0627 + (i % 28)) + String.fromCharCode(0x0627 + (Math.floor(i / 28) % 28)) + String.fromCharCode(0x0627 + ((i * 3) % 28)));
const T = (i) => [0, 1, 2, 3, 4].map((k) => W[(i * 5 + k) % 400]).join(' ');
const mk = (id, title, ch, extra = {}) => ({ platform: 'youtube', id, key: 'youtube:' + id, kind: 'video', title, channel: ch, channelId: 'c-' + ch, domain: 'cam', published: new Date(NOW - 864e5).toISOString(), duration: 600, short: false, stats: {}, ...extra });

test('isCorp / arabicish helpers', () => {
  assert.ok(rank.isCorp({ channel: 'Hikvision Corporate Channel', title: 'Case study' }));
  assert.ok(rank.isCorp({ channel: 'Dahua Technology', title: 'New camera feature' }));
  assert.ok(!rank.isCorp({ channel: 'HIK بالعربي', title: 'كيفاش تقنية DarkFighter' }), 'Arabic title from a brand channel is not demoted');
  assert.ok(!rank.isCorp({ channel: 'Alex Hormozi', title: 'Sales' }));
  assert.ok(rank.arabicish('كيفاش تخدم') && !rank.arabicish('How to sell') && rank.arabicish('كاميرات Hikvision للمحلات'));
});

test('first screen: a corporate promo never opens the feed even if it scores best; max 2 per 20; boosts for «why» + Arabic', () => {
  const items = [mk('corp0', 'Case study: factory', 'Hikvision Corporate Channel', { stats: { views: 1e6 }, curated: true })];
  for (let i = 1; i <= 5; i++) items.push(mk('corp' + i, 'Hikvision ' + ['alpha','bravo','charlie','delta','echo'][i - 1] + ' ' + ['lens','audio','cloud','night','smart'][i - 1], 'Hikvision Corporate Channel', { domain: 'cam' }));
  for (let i = 0; i < 30; i++) items.push(mk('ar' + i, 'شرح ' + T(i), 'قناة عربية ' + (i % 9), { domain: i % 2 ? 'cam' : 'biz', why: i < 3 ? 'طبقها على Vortech' : undefined }));
  const out = rank.rankItems(items, [], { now: NOW, prefs: { priority: {} } });
  assert.ok(out.length >= 30);
  assert.ok(!rank.isCorp(out[0]) && !rank.isCorp(out[1]) && !rank.isCorp(out[2]), 'first three are not corporate: ' + out.slice(0, 3).map((x) => x.id));
  assert.ok(out.slice(0, 20).filter(rank.isCorp).length <= 2, 'at most 2 corporate in the first 20');
  const explain = out.find((x) => x.id === 'ar0').explain.bonus; assert.strictEqual(explain.why, 8); assert.strictEqual(explain.arabic, 6);
  assert.strictEqual(out.find((x) => x.id === 'corp3').explain.bonus.corp, -10);
  // deterministic
  assert.deepStrictEqual(rank.rankItems(items, [], { now: NOW, prefs: { priority: {} } }).map((x) => x.id), out.map((x) => x.id));
});

test('no account streaks and identical titles are deduped (best-ranked copy kept)', () => {
  const items = [];
  for (let i = 0; i < 8; i++) items.push(mk('a' + i, 'فيديو ' + T(i + 30), 'نفس القناة', { channelId: 'same', domain: ['fin', 'biz', 'ai', 'ecom'][i % 4] }));
  for (let i = 0; i < 8; i++) items.push(mk('b' + i, 'عنوان ' + T(i + 50), 'قناة ب' + (i % 4), { channelId: 'b' + (i % 4), domain: ['re', 'eng', 'china', 'money'][i % 4] }));
  items.push(mk('d1', 'سهمك ده حلال؟ فلتر الديون في ١٥ ثانية', 'ثروة', { channelId: 'tharwa', domain: 'fin' }), mk('d2', 'سهمك ده حلال؟ فلتر الديون في ١٥ ثانية!', 'ثروة', { channelId: 'tharwa', domain: 'fin' }));
  const out = rank.rankItems(items, [], { now: NOW, prefs: { priority: {} } });
  assert.strictEqual(out.filter((x) => x.title.startsWith('سهمك ده حلال')).length, 1, 'one copy of the duplicate title');
  let run = 1, maxRun = 1; for (let i = 1; i < Math.min(12, out.length); i++) { run = out[i].channelId === out[i - 1].channelId ? run + 1 : 1; maxRun = Math.max(maxRun, run); }
  assert.ok(maxRun <= 2, 'max 2 in a row from one account in the first 12, got ' + maxRun);
});

test('YouTube embed errors 100/101/150 hide that video on this device for 14 days; transient errors do not', () => {
  assert.ok(app.includes("[100, 101, 150].includes(e && e.data)") && app.includes('markBad(bi.id)'));
  assert.ok(app.includes("const BAD_KEY = 'rilzat:bad', BAD_TTL = 14 * 864e5;"));
  assert.ok(app.includes("!(i.platform === 'youtube' && bad[i.id])"));
  assert.ok(app.includes('onError: (e) =>'));
});

test('generic «ليش جبتلي هذا؟» sentences are hidden; specific ones stay', () => {
  const m = app.match(/const GENERIC_REASON = (\/.*\/);/); assert.ok(m, 'GENERIC_REASON present');
  const re = eval(m[1]); // regex literal from our own source
  for (const g of ['جديد من حساب تتبعو (الاستثمار)', 'من الحسابات لي تتبعهم (بزنس)', 'مرتبط بأهدافك التجارية (الكاميرات)', 'مرتبط بالمجالات لي تحبها (الصين)']) assert.ok(re.test(g), g);
  for (const k of ['عجبك من قبل محتوى من X', 'قريب من «abc» لي عجبك', 'مختار ومراجَع، فيه فايدة تطبقها', 'قيمة عالية: شرح عملي ومعمّق (بزنس)']) assert.ok(!re.test(k), k);
  assert.ok(app.includes('ليش جبتلي هذا؟${reasonTxt(it.reason)} ·'));
  assert.ok(app.includes('class="dchip" data-act="why" aria-label="ليش جبتلي هذا؟'), 'v34: the domain chip opens «ليش جبتلي هذا؟»');
});

test('isCorp covers more brand channels, Arabic names, mixed-case suffixes and the corp flag (issue #39)', () => {
  assert.ok(rank.isCorp({ channel: 'Ajax Systems', title: 'New hub' }));
  assert.ok(rank.isCorp({ channel: 'HikvisionMENA', title: 'Product launch' }));
  assert.ok(rank.isCorp({ channel: 'Reolink', title: 'Argus 4 review' }));
  assert.ok(rank.isCorp({ channel: 'داهوا', title: 'New NVR' }));
  assert.ok(rank.isCorp({ channel: 'Some Brand', corp: true, title: 'Promo' }));
  assert.ok(!rank.isCorp({ channel: 'Some Brand', corp: true, title: 'عرض خاص على الكاميرات' }), 'Arabic title is never demoted');
  assert.ok(!rank.isCorp({ channel: 'Axis of Evil Podcast', title: 'Episode 2' }), 'no bare "axis" false positive');
  assert.ok(!rank.isCorp({ channel: 'Tapology Show', title: 'Fights' }) && !rank.isCorp({ channel: 'Simoun TV', title: 'x' }), 'short brand names need a word boundary');
  assert.ok(!rank.isCorp({ channel: 'Hikmet Academy', title: 'Sales' }), 'no loose prefix false positive');
  assert.ok(!rank.isCorp({ channel: 'Alex Hormozi', title: 'Sales' }));
});

test('isCorp false-positive check on every real non-brand channel name in the cache (issue #40)', () => {
  const names = ['Alex Hormozi', 'ePreneurs', 'Codie Sanchez', 'Goldenshiny Trading', 'Finance Bdarija', 'Ahmed Hisham Banknote', 'Mounaim RA', 'BBC Learning English', 'علي الحامد', 'Aziz Nawfal  | عزيز نوفل', 'Graham Stephan', 'yaserbabachina', 'English with Lucy', "Rachel's English", 'Salem DZTube', 'walid mahdi', 'ePreneurs حسام الدين حسن', 'Yehia Tech يحيى تك', 'مدرسة الذكاء الاصطناعي', 'Matt Wolfe', 'Naif Almahmoud نايف المحمود', 'احتراف كاميرات المراقبة', 'Ilyes Derradji', 'Elmoudjaz', 'TSA', 'Reuters', 'Swanson Business', 'Axis Bank News'];
  for (const n of names) assert.ok(!rank.isCorp({ channel: n, title: 'English title here' }), 'not corp: ' + n);
  for (const n of ['Hikvision Corporate Channel', 'Dahua Technology Channel']) assert.ok(rank.isCorp({ channel: n, title: 'English title here' }), 'corp: ' + n);
});
