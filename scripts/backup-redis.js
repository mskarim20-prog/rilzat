#!/usr/bin/env node
// نسخة احتياطية محلية لمفاتيح Redis (Upstash) -> JSON. الاستعمال:
//   node scripts/backup-redis.js [--env .upstash.env] [--prefix rilzat:] [--out backups/]
// الملف الناتج فيه بيانات خاصة: ما تحطوش في git (backups/ في .gitignore).
'use strict';
const fs = require('fs'); const path = require('path');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const envFile = arg('env', path.join(__dirname, '..', '.upstash.env'));
if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"\n]*)"?\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; }
const kv = require('../lib/kv');
const prefix = arg('prefix', process.env.STORE_PREFIX || 'rilzat:');
const outDir = arg('out', path.join(__dirname, '..', 'backups'));
(async () => {
  if (!kv.enabled) { console.error('UPSTASH_REDIS_REST_URL/TOKEN مفقودين'); process.exit(1); }
  const keys = []; let cur = '0';
  do { const [c, ks] = await kv.cmd(['SCAN', cur, 'MATCH', prefix + '*', 'COUNT', 200]); cur = String(c); keys.push(...ks); } while (cur !== '0');
  const out = { prefix, at: new Date().toISOString(), keys: {} };
  for (const k of keys) {
    const t = await kv.cmd(['TYPE', k]);
    const v = t === 'string' ? await kv.cmd(['GET', k]) : t === 'hash' ? await kv.cmd(['HGETALL', k]) : t === 'list' ? await kv.cmd(['LRANGE', k, 0, -1]) : t === 'set' ? await kv.cmd(['SMEMBERS', k]) : t === 'zset' ? await kv.cmd(['ZRANGE', k, 0, -1, 'WITHSCORES']) : null;
    out.keys[k] = { type: t, value: v, ttl: await kv.cmd(['TTL', k]) };
  }
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const f = path.join(outDir, `redis-${prefix.replace(/[^\w-]/g, '_')}${out.at.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(f, JSON.stringify(out, null, 1), { mode: 0o600 });
  console.log(`backup: ${keys.length} keys -> ${f}`);
})().catch((e) => { console.error('backup failed:', e.message); process.exit(1); });
