// تخزين دائم: ملف محلي في STATE_DIR + نسخة في Upstash Redis (إذا كاين) باش ما تروحش التفضيلات كي يعاود يبدا السرفر
// الهوية: مولى مفتاح التصويت (مستعمل واحد). المفاتيح: <prefix><name>، مثلا rilzat:feedback (متوافق مع النسخة القديمة)
'use strict';
const fs = require('fs');
const path = require('path');
function createStore({ stateDir, url = '', token = '', prefix = 'rilzat:' }) {
  try { fs.mkdirSync(stateDir, { recursive: true }); } catch {}
  const on = !!(url && token);
  const local = (n) => path.join(stateDir, prefix.replace(/[^\w-]/g, '_') + n + '.json');
  async function up(cmd) {
    const r = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(8000) });
    const j = await r.json(); if (j.error) throw new Error(j.error); return j.result;
  }
  return {
    remote: on, prefix,
    async load(name, def) {
      if (on) { try { const v = await up(['GET', prefix + name]); if (v) return JSON.parse(v); } catch (e) { console.error('[store] upstash get', name, e.message); } }
      try { return JSON.parse(fs.readFileSync(local(name), 'utf8')); } catch {}
      return def;
    },
    async save(name, val) {
      const s = JSON.stringify(val);
      try { fs.writeFileSync(local(name), s); } catch (e) { console.error('[store] local', name, e.message); }
      if (on) { try { await up(['SET', prefix + name, s]); } catch (e) { console.error('[store] upstash set', name, e.message); return false; } }
      return true;
    },
    async del(name) { try { fs.unlinkSync(local(name)); } catch {} if (on) { try { await up(['DEL', prefix + name]); } catch {} } },
    async keys() { if (!on) return []; try { return await up(['KEYS', prefix + '*']); } catch { return []; } },
  };
}
module.exports = { createStore };
