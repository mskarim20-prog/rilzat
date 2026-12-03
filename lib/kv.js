// تخزين دائم: Upstash Redis REST (خطة مجانية) + ملف محلي احتياطي. بلا مكتبات خارجية.
'use strict';
const URL_ = process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const PREFIX = process.env.STORE_PREFIX || 'rilzat:';
const enabled = !!(URL_ && TOKEN);
const k = (name) => PREFIX + name;

async function cmd(arr) {
  if (!enabled) throw new Error('upstash off');
  const r = await fetch(URL_, { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(arr), signal: AbortSignal.timeout(8000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('upstash ' + r.status + ' ' + (j.error || ''));
  return j.result;
}
async function pipeline(cmds) {
  if (!enabled) throw new Error('upstash off');
  const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(cmds), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !Array.isArray(j)) throw new Error('upstash pipeline ' + r.status);
  return j.map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}
// كتابة بالترتيب (باش ما تسبقش كتابة قديمة كتابة جديدة) + عدّاد الأخطاء
let chain = Promise.resolve(); const stats = { ok: 0, fail: 0, lastError: null };
function write(arr) {
  if (!enabled) return Promise.resolve(null);
  const p = chain.then(() => cmd(arr)).then((v) => { stats.ok++; return v; }, (e) => { stats.fail++; stats.lastError = String(e.message).slice(0, 80); console.error('[kv]', stats.lastError); return null; });
  chain = p; return p;
}
const flush = () => chain;
module.exports = { enabled, PREFIX, k, cmd, pipeline, write, flush, stats };
