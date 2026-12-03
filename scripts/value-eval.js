#!/usr/bin/env node
// تقييم ValueScore مقابل تصنيف المالك (SPEC F-04: 40 عنصر ⇒ فصل ≥ 75%).
// الاستعمال: node scripts/value-eval.js labels.json   — الملف: [{ "title": "...", "description": "...", "duration": 600, "label": "useful" | "trivial" }]
// ما يتصل بحتى خدمة؛ يقرا الملف برك ويطبع النتيجة.
'use strict';
const fs = require('fs');
const { valueScore, separation } = require('../lib/value');
const file = process.argv[2]; if (!file) { console.error('usage: node scripts/value-eval.js labels.json'); process.exit(2); }
const rows = JSON.parse(fs.readFileSync(file, 'utf8')).filter((x) => x && (x.label === 'useful' || x.label === 'trivial'));
const scored = rows.map((x) => ({ ...x, score: valueScore(x).score }));
const r = separation(scored);
console.log(JSON.stringify({ ...r, worst: scored.filter((x) => (x.label === 'useful') !== (x.score >= 50)).map((x) => ({ title: String(x.title).slice(0, 80), label: x.label, score: x.score })).slice(0, 10) }, null, 1));
process.exit(r.ok && r.passes ? 0 : 1);
