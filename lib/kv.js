// تخزين دائم: Upstash Redis REST (خطة مجانية) + ملف محلي احتياطي. بلا مكتبات خارجية.
'use strict';
const URL_ = process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const PREFIX = process.env.STORE_PREFIX || 'rilzat:';
const enabled = !!(URL_ && TOKEN);
const k = (name) => PREFIX + name;

// أخطاء الشبكة (انقطاع، timeout، DNS) تولّي Error نظيف بلا رابط ولا توكن، باش ما يتسرّب والو للّوغ
async function post(url, body, ms) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) }); }
  catch (e) { const err = new Error('upstash network ' + (e && e.name === 'TimeoutError' ? 'timeout' : 'error')); err.network = true; throw err; }
  return r;
}
async function cmd(arr) {
  if (!enabled) throw new Error('upstash off');
  const r = await post(URL_, arr, 8000);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('upstash ' + r.status + ' ' + String(j.error || '').slice(0, 60));
  return j.result;
}
async function pipeline(cmds) {
  if (!enabled) throw new Error('upstash off');
  const r = await post(URL_.replace(/\/$/, '') + '/pipeline', cmds, 10000);
  const j = await r.json().catch(() => null);
  if (!r.ok || !Array.isArray(j)) throw new Error('upstash pipeline ' + r.status);
  return j.map((x) => { if (x && x.error) throw new Error('upstash ' + String(x.error).slice(0, 60)); return x && x.result; });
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
