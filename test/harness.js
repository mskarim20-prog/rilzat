'use strict';
// أداة مشتركة للاختبارات: تشغيل سيرفر حقيقي محلي بلا شبكة خارجية (DISABLE_REFRESH، بلا Upstash)
const { spawn } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const PW = 'h-test-pass'; const KEY = 'h-vote-key'; const SECRET = 'h'.repeat(40);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
function startServer(port, dir, extra = {}) {
  const env = { ...process.env, PORT: String(port), STATE_DIR: dir, APP_PASSWORD: PW, SESSION_SECRET: SECRET, VOTE_KEY: KEY, STORE_PREFIX: 'h:', DISABLE_REFRESH: '1', ...extra };
  if (!extra.UPSTASH_REDIS_REST_URL) { delete env.UPSTASH_REDIS_REST_URL; delete env.UPSTASH_REDIS_REST_TOKEN; }
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'pipe' });
  const logs = []; child.stderr.on('data', (d) => logs.push(String(d))); child.stdout.on('data', (d) => logs.push(String(d)));
  const base = 'http://127.0.0.1:' + port;
  const call = async (p, opts = {}) => { const r = await fetch(base + p, opts); const t = await r.text(); let body = null; try { body = JSON.parse(t); } catch { body = t; } return { status: r.status, body, headers: r.headers }; };
  const ready = async () => { for (let i = 0; i < 50; i++) { try { const h = await call('/healthz'); if (h.status === 200) return h.body; } catch {} await sleep(200); } throw new Error('server did not start: ' + logs.join('')); };
  const login = async () => { const r = await call('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ password: PW }) }); return { cookie: (r.headers.get('set-cookie') || '').split(';')[0], 'content-type': 'application/json', origin: base }; };
  const post = (h, p, body) => call(p, { method: 'POST', headers: { origin: base, 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
  const stop = () => new Promise((res) => { if (child.exitCode != null) return res(); child.once('exit', res); child.kill('SIGTERM'); });
  return { call, ready, login, post, stop, logs, base };
}
const accounts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/accounts.json'), 'utf8'));
const firstOf = {}; for (const a of accounts) if (a.platform === 'youtube' && a.channelId && !firstOf[a.channelId]) firstOf[a.channelId] = a.domain;
const chansOf = (d) => Object.keys(firstOf).filter((c) => firstOf[c] === d);
const vid = (id, channelId, domain, extra = {}) => ({ platform: 'youtube', id, title: 'Test video ' + id, channel: 'Ch ' + channelId, channelId, domain, published: new Date().toISOString(), duration: 600, short: false, stats: {}, ...extra });
module.exports = { startServer, tmp, sleep, chansOf, vid, PW, KEY, ROOT };
