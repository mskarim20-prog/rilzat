// يقرا /workspace/reels-bot/accounts.md ويخرج data/accounts.json (قنوات يوتيوب حسب المجال)
const fs = require('fs');
const path = require('path');
const SRC = process.env.ACCOUNTS_MD || '/workspace/reels-bot/accounts.md';
const KEYS = { 1: 'fin', 2: 're', 3: 'biz', 4: 'china', 5: 'eng', 6: 'ecom', 7: 'ai', 8: 'trade', 9: 'money', 10: 'cam' };
const md = fs.readFileSync(SRC, 'utf8');
let domain = null;
const out = [];
const seen = new Set();
for (const line of md.split('\n')) {
  const h = line.match(/^##\s+(\d+)\)/);
  if (h) { domain = KEYS[h[1]] || null; continue; }
  if (/^##\s/.test(line)) { domain = null; continue; }
  if (!domain || !line.startsWith('|')) continue;
  const cells = line.split('|').map((c) => c.trim());
  const platform = cells[1];
  const name = cells[2];
  const status = cells[cells.length - 2] || '';
  if (/أرشيف/.test(status) || /أرشيف/.test(platform)) continue;
  for (const m of line.matchAll(/youtube\.com\/channel\/(UC[\w-]{22})/g)) {
    const key = m[1] + ':' + domain;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ platform: 'youtube', channelId: m[1], name: name.replace(/\s*\(.*?\)\s*/g, ' ').trim(), domain, status });
  }
  const tt = line.match(/tiktok\.com\/@([\w.]+)/);
  if (tt) out.push({ platform: 'tiktok', handle: tt[1], name, domain, status, note: 'مصدر للتحقق اليدوي برك: ما نجيبوش منو فيديوهات أوتوماتيك' });
}
// قنوات مذكورة "(فوق)" تنتمي لعدة مجالات: نزيدهم بالاسم
const byName = {};
for (const a of out) if (a.platform === 'youtube') byName[a.name.split(' ')[0]] = a;
domain = null;
for (const line of md.split('\n')) {
  const h = line.match(/^##\s+(\d+)\)/);
  if (h) { domain = KEYS[h[1]] || null; continue; }
  if (!domain || !line.includes('(فوق)')) continue;
  const name = line.split('|')[2].trim();
  for (const n of name.split('/').map((s) => s.trim())) {
    const ref = Object.values(byName).find((a) => n && a.name.startsWith(n.split(' ')[0]));
    if (ref && !out.some((a) => a.channelId === ref.channelId && a.domain === domain)) out.push({ ...ref, domain });
  }
}
fs.writeFileSync(path.join(__dirname, '..', 'data', 'accounts.json'), JSON.stringify(out, null, 2));
console.log('accounts:', out.length, 'youtube:', out.filter((a) => a.platform === 'youtube').length);
