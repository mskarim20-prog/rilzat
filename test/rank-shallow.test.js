'use strict';
const test = require('node:test');
const assert = require('node:assert');
const rank = require('../lib/rank');

const now = Date.now();
const mk = (key, title, ch, duration) => ({ key, title, domain: 'bus', kind: 'video', channelId: ch, channel: ch, duration, curated: true, published: new Date(now - 864e5).toISOString() });
const shallowVotes = (depth) => [1, 2, 3, 4].map((i) => ({ key: 'rej' + i, vote: 'dislike', reason: 'shallow', ts: now - 1000 * i, domain: 'bus', channel: 'chR' + i, short: true, title: 'zzq' + i + ' wxv' + i, tokens: ['zzq' + i, 'wxv' + i], ...(depth == null ? {} : { depth }) }));
const shallowPenalty = (out, key) => (out.find((x) => x.key === key).explain.penalties.shallow) || 0;
const items = () => [{ ...mk('mid', 'tutorial lesson alpha beta gamma', 'chA', 100), why: 'x' }, mk('deep', 'guide epsilon zeta eta theta', 'chB', 3000), mk('low', 'iota kappa lambda mu', 'chC', 100)];

test('shallow penalty threshold is relative to the depth of what was rejected', () => {
  const f = rank.features(items()[0]).depth; // deeper than the old fixed 0.7 cutoff
  assert.ok(f > 0.7 && f < 0.85, 'fixture depth ' + f);
  assert.ok(rank.features(items()[2]).depth < 0.7 && rank.features(items()[1]).depth >= 0.95);
  const out = rank.rankItems(items(), shallowVotes(f), { now });
  assert.ok(shallowPenalty(out, 'mid') > 0, 'item as shallow as the rejected ones is penalised');
  assert.ok(shallowPenalty(out, 'low') > shallowPenalty(out, 'mid'), 'shallower item is penalised more');
  assert.strictEqual(shallowPenalty(out, 'deep'), 0, 'clearly deeper item is not penalised');
});

test('old votes without a stored depth keep the previous fixed 0.7 cutoff', () => {
  const out = rank.rankItems(items(), shallowVotes(null), { now });
  assert.strictEqual(shallowPenalty(out, 'mid'), 0, 'mid (>0.7) not penalised without depth data');
  assert.ok(shallowPenalty(out, 'low') > 0, 'low (<0.7) still penalised');
});

test('no shallow rejections means no shallow penalty', () => {
  const out = rank.rankItems(items(), [], { now });
  for (const k of ['mid', 'deep', 'low']) assert.strictEqual(shallowPenalty(out, k), 0);
});
