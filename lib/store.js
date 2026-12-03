// تخزين: Upstash أولاً (دائم) + ملف محلي ككاش. ما نستبدلوش بيانات بعيدة سليمة بنسخة محلية قديمة.
'use strict';
const fs = require('fs');
const path = require('path');
function createStore({ stateDir, url = '', token = '', prefix = 'rilzat:' }) {
  try { fs.mkdirSync(stateDir, { recursive: true }); } catch {}
  const on = !!(url && token);
  const local = (n) => path.join(stateDir, prefix.replace(/[^\w-]/g, '_') + n + '.json');
  const chains = new Map();
  const enqueue = (name, fn) => {
    const p = (chains.get(name) || Promise.resolve()).then(fn, fn);
    chains.set(name, p.catch(() => {}));
    return p;
  };
  async function up(cmd) {
    let r;
    try { r = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(8000) }); }
    catch (e) { const err = new Error('store network ' + (e && e.name === 'TimeoutError' ? 'timeout' : 'error')); err.code = 'STORE'; throw err; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) { const err = new Error('store ' + r.status); err.code = 'STORE'; throw err; }
    return j.result;
  }
  function writeLocal(name, s) { try { fs.writeFileSync(local(name), s); return true; } catch (e) { console.error('[store] local', name, e.message); return false; } }
  return {
    remote: on, prefix,
    async load(name, def) {
      if (on) {
        // fail-closed: إذا Redis طايح ما نرجعوش كاش محلي قديم (باش ما نكتبوهش فوق البيانات السليمة من بعد)
        try {
          const v = await up(['GET', prefix + name]);
          if (v) { writeLocal(name, typeof v === 'string' ? v : JSON.stringify(v)); return typeof v === 'string' ? JSON.parse(v) : v; }
          return def;
        } catch (e) { console.error('[store] upstash get', name, e.message); const err = new Error('store unavailable'); err.code = 'STORE'; throw err; }
      }
      try { return JSON.parse(fs.readFileSync(local(name), 'utf8')); } catch {}
      return def;
    },
    async save(name, val) {
      return enqueue(name, async () => {
        const s = JSON.stringify(val);
        if (on) {
          try { await up(['SET', prefix + name, s]); writeLocal(name, s); return true; }
          catch (e) { console.error('[store] upstash set', name, e.message); writeLocal(name, s); return false; }
        }
        return writeLocal(name, s);
      });
    },
    async del(name) { try { fs.unlinkSync(local(name)); } catch {} if (on) { try { await up(['DEL', prefix + name]); } catch {} } },
    async keys() { if (!on) return []; try { return await up(['KEYS', prefix + '*']); } catch { return []; } },
  };
}
module.exports = { createStore };
