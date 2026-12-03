// ملفات المشاريع والأهداف (SPEC F-25 / F-21) — مبنية ومطفية.
// ما فيها حتى اختيار تخزين: التخزين «محوّل» (adapter) يتعطى من برّا. ما كاين حتى محوّل دائم مبني؛
// القرار #6 (وين ونتشفرو كيفاش) تاع المالك. الموجود: «memory» للمعاينة والتستات برك (يتمسح مع إعادة التشغيل).
'use strict';
const TEMPLATES = ['GARDEX', 'DILAN', 'VORTECH', 'GDX-CONNECT']; // أسماء برك، بلا محتوى مخترع
const LISTS = ['goals', 'challenges', 'opportunities', 'decisions'];
const MAX = { projects: 20, list: 50, tasks: 100, kpis: 20, text: 300, name: 60 };
const clean = (s, m = MAX.text) => String(s == null ? '' : s).replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, m);
const num = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(+v) && Math.abs(+v) <= 1e12 ? +v : null;
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function empty() { return { projects: [] }; }
function blank(name) { return { id: id(), name: clean(name, MAX.name), goals: [], challenges: [], opportunities: [], decisions: [], tasks: [], kpis: [], updated: new Date().toISOString() }; }
// كل العمليات صافية: ترجع { ok, data, error } وما تبدّلش المدخل
function apply(data, op) {
  const d = JSON.parse(JSON.stringify(data && Array.isArray(data.projects) ? data : empty()));
  const o = op || {}; const P = (pid) => d.projects.find((p) => p.id === pid);
  const done = (p) => { if (p) p.updated = new Date().toISOString(); return { ok: true, data: d }; };
  switch (o.action) {
    case 'create': {
      const name = clean(o.name, MAX.name); if (!name) return { ok: false, error: 'name' };
      if (d.projects.length >= MAX.projects) return { ok: false, error: 'full' };
      if (d.projects.some((p) => p.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'dup' };
      const p = blank(name); d.projects.push(p); return done(p);
    }
    case 'rename': { const p = P(o.id); const name = clean(o.name, MAX.name); if (!p) return { ok: false, error: 'id' }; if (!name) return { ok: false, error: 'name' }; p.name = name; return done(p); }
    case 'delete': { const n = d.projects.length; d.projects = d.projects.filter((p) => p.id !== o.id); return n === d.projects.length ? { ok: false, error: 'id' } : { ok: true, data: d }; }
    case 'add': { // add item to goals/challenges/opportunities/decisions
      const p = P(o.id); if (!p) return { ok: false, error: 'id' }; if (!LISTS.includes(o.list)) return { ok: false, error: 'list' };
      const text = clean(o.text); if (!text) return { ok: false, error: 'text' }; if (p[o.list].length >= MAX.list) return { ok: false, error: 'full' };
      p[o.list].push({ id: id(), text, at: new Date().toISOString() }); return done(p);
    }
    case 'remove': { const p = P(o.id); if (!p || !LISTS.concat(['tasks', 'kpis']).includes(o.list)) return { ok: false, error: 'id' }; const n = p[o.list].length; p[o.list] = p[o.list].filter((x) => x.id !== o.itemId); return n === p[o.list].length ? { ok: false, error: 'item' } : done(p); }
    case 'task': { const p = P(o.id); if (!p) return { ok: false, error: 'id' }; const text = clean(o.text); if (!text) return { ok: false, error: 'text' }; if (p.tasks.length >= MAX.tasks) return { ok: false, error: 'full' }; p.tasks.push({ id: id(), text, done: false }); return done(p); }
    case 'toggle': { const p = P(o.id); const t = p && p.tasks.find((x) => x.id === o.itemId); if (!t) return { ok: false, error: 'item' }; t.done = !t.done; t.doneAt = t.done ? new Date().toISOString() : undefined; return done(p); }
    case 'kpi': {
      const p = P(o.id); if (!p) return { ok: false, error: 'id' }; const name = clean(o.name, MAX.name); const target = num(o.target), current = num(o.current == null || o.current === '' ? 0 : o.current);
      if (!name || target == null || target === 0 || current == null) return { ok: false, error: 'kpi' };
      const k = p.kpis.find((x) => x.name === name); if (k) { k.target = target; k.current = current; } else { if (p.kpis.length >= MAX.kpis) return { ok: false, error: 'full' }; p.kpis.push({ id: id(), name, target, current }); }
      return done(p);
    }
    default: return { ok: false, error: 'action' };
  }
}
// التقدم: من المهام المكملة والمؤشرات المسجلة برك (بلا تقدير)
function progress(p) {
  const tasks = p.tasks.length ? p.tasks.filter((t) => t.done).length / p.tasks.length : null;
  const k = p.kpis.map((x) => Math.max(0, Math.min(1, x.current / x.target)));
  const kpis = k.length ? k.reduce((a, b) => a + b, 0) / k.length : null;
  const parts = [tasks, kpis].filter((x) => x != null);
  return { tasksPct: tasks == null ? null : Math.round(tasks * 100), kpisPct: kpis == null ? null : Math.round(kpis * 100), overallPct: parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) : null };
}
function view(data) { return { projects: (data.projects || []).map((p) => ({ ...p, progress: progress(p) })), templates: TEMPLATES, max: MAX.projects }; }

// محوّلات التخزين. ما كاين حتى محوّل دائم هنا عن قصد.
function memoryAdapter() { let v = empty(); return { kind: 'memory', persistent: false, load: async () => v, save: async (x) => { v = x; return true; } }; }
function adapterFrom(env) {
  if (env.PROJECTS_ENABLED !== '1') return { enabled: false, reason: 'disabled' };
  if (env.PROJECTS_STORE === 'memory') return { enabled: true, adapter: memoryAdapter() };
  return { enabled: false, reason: 'no-store' }; // مفعّل بلا تخزين مختار ⇒ يبقى مطفي
}
module.exports = { apply, progress, view, empty, adapterFrom, memoryAdapter, TEMPLATES, MAX };
