'use strict';
// مراجعة #12: تحقق صارم من محتوى النسخة الاحتياطية قبل الاسترجاع
const test = require('node:test');
const assert = require('node:assert');
const BK = require('../lib/backup');
const rank = require('../lib/rank');
const D = require('../lib/domains');
const o = { modes: rank.MODES, codeOk: D.validCode };
const T = Date.parse('2026-12-01T10:00:00Z');
const good = () => ({
  feedback: { votes: [{ key: 'yt:abc', vote: 'dislike', reason: 'shallow', ts: T, kind: 'video', domain: 'cam', channel: 'UC1', channelName: 'X', short: true, title: 't', tokens: ['cam'], depth: 0.4 }] },
  signals: { items: [{ key: 'yt:abc', type: 'watch', ms: 12000, pct: 0.5, ts: T, kind: 'video', domain: 'cam', short: false, title: 't', tokens: [] }] },
  prefs: { priority: { cam: 2 }, mode: 'none', blocked: ['UC9'], excludedTopics: ['x'], blockedNames: { UC9: 'n' }, weights: { cred: 0.3 }, mix: { matched: 0.6 }, platformsOff: ['tiktok'], evil: '<script>' },
});

test('valid backup passes; unknown fields stripped; input not mutated', () => {
  const d = good(); const snap = JSON.stringify(d);
  d.feedback.votes[0].extra = 'x';
  const r = BK.validate(d, o);
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.prefs.evil, undefined); assert.strictEqual(r.feedback.votes[0].extra, undefined);
  assert.strictEqual(r.signals.items[0].ms, 12000);
  delete d.feedback.votes[0].extra; assert.strictEqual(JSON.stringify(d), snap);
});

test('corrupt or unexpected content is rejected as a whole', () => {
  const bad = [
    [(d) => { d.feedback = null; }, 'shape'],
    [(d) => { d.feedback.votes = {}; }, 'votes'],
    [(d) => { d.feedback.votes[0].vote = 'love'; }, 'vote-record'],
    [(d) => { d.feedback.votes[0].ts = '2026-01-01'; }, 'vote-record'],
    [(d) => { d.feedback.votes[0].ts = 1; }, 'vote-record'],
    [(d) => { d.feedback.votes[0].key = 'x'.repeat(601); }, 'vote-record'],
    [(d) => { d.feedback.votes[0].depth = 7; }, 'vote-record'],
    [(d) => { d.feedback.votes[0].tokens = 'cam'; }, 'vote-record'],
    [(d) => { d.feedback.votes.push(null); }, 'vote-record'],
    [(d) => { d.feedback.votes = Array.from({ length: BK.MAX_VOTES + 1 }, () => good().feedback.votes[0]); }, 'votes'],
    [(d) => { d.signals.items[0].type = 'unsave'; }, 'signal-record'],
    [(d) => { d.signals.items[0].ms = -5; }, 'signal-record'],
    [(d) => { d.signals.items[0].pct = 2; }, 'signal-record'],
    [(d) => { d.prefs = []; }, 'prefs'],
    [(d) => { d.prefs.mode = 'hack'; }, 'prefs'],
    [(d) => { d.prefs.priority = { cam: 9 }; }, 'prefs'],
    [(d) => { d.prefs.priority = { '../x': 1 }; }, 'prefs'],
    [(d) => { d.prefs.weights = { cred: 'high' }; }, 'prefs'],
    [(d) => { d.prefs.platformsOff = ['myspace']; }, 'prefs'],
    [(d) => { d.prefs.mix = { evil: 0.5 }; }, 'prefs'],
    [(d) => { d.prefs.blocked = [{}]; }, 'prefs'],
  ];
  for (const [mut, err] of bad) { const d = good(); mut(d); const r = BK.validate(d, o); assert.strictEqual(r.ok, false, String(mut)); assert.strictEqual(r.error, err, String(mut)); }
});

test('empty prefs default safely; restore endpoint uses the validator', () => {
  const d = good(); d.prefs = {}; const r = BK.validate(d, o);
  assert.deepStrictEqual(r.prefs, { priority: {}, mode: 'none', blocked: [], excludedTopics: [] });
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(/BK\.validate\(data/.test(src) && /feedback = v\.feedback; signals = v\.signals; prefs = v\.prefs;/.test(src));
});
