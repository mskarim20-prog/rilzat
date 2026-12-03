'use strict';
const test = require('node:test');
const assert = require('node:assert');
const rank = require('../lib/rank');

const now = Date.now();
const mk = (key, o = {}) => ({
  key,
  title: o.title || ('video ' + key + ' alpha beta gamma'),
  domain: o.domain || 'biz',
  kind: 'video',
  channelId: o.ch || ('ch' + key),
  channel: o.ch || ('ch' + key),
  duration: o.duration || 600,
  curated: true,
  published: new Date(now - (o.ageDays || 1) * 864e5).toISOString(),
});
const keys = (out) => out.map((x) => x.key);
const score = (out, key) => out.find((x) => x.key === key).score;

test('dislike removes that item only, not the rest of the domain', () => {
  const items = [mk('a'), mk('b'), mk('c', { domain: 'fin' })];
  const votes = [{ key: 'a', vote: 'dislike', reason: 'topic', ts: now, domain: 'biz', channel: 'cha', title: items[0].title }];
  const out = rank.rankItems(items, votes, { now });
  assert.deepStrictEqual(keys(out).sort(), ['b', 'c']);
});

test('blocked channel is excluded from prefs.blocked and from a block_account vote', () => {
  const items = [mk('a', { ch: 'bad' }), mk('b', { ch: 'good' })];
  const fromPrefs = rank.rankItems(items, [], { now, prefs: { blocked: ['bad'] } });
  const fromVote = rank.rankItems(items, [{ key: 'x', vote: 'dislike', reason: 'block_account', ts: now, domain: 'biz', channel: 'bad', title: 'z' }], { now });
  assert.deepStrictEqual(keys(fromPrefs), ['b']);
  assert.deepStrictEqual(keys(fromVote), ['b']);
});

test('paused domain is excluded', () => {
  const items = [mk('a', { domain: 'biz' }), mk('b', { domain: 'fin' })];
  assert.deepStrictEqual(keys(rank.rankItems(items, [], { now, pausedDomains: ['biz'] })), ['b']);
});

test('liking items in a domain raises a similar unseen item in that domain', () => {
  const likes = [1, 2, 3].map((i) => ({ key: 'liked' + i, vote: 'like', ts: now - 1000 * i, domain: 'biz', channel: 'chL' + i, title: 'packaging factory line setup ' + i }));
  const items = [
    mk('biznew', { domain: 'biz', title: 'packaging factory line guide', ch: 'chN' }),
    mk('finnew', { domain: 'fin', title: 'stock dividend yield basics', ch: 'chF' }),
  ];
  const base = rank.rankItems(items, [], { now });
  const after = rank.rankItems(items, likes, { now });
  assert.ok(score(after, 'biznew') > score(base, 'biznew'), 'biz score should rise after likes');
  assert.ok(score(after, 'biznew') > score(after, 'finnew'), 'liked domain stays ahead');
});

test('removing a like restores the previous order and scores', () => {
  const items = [mk('a'), mk('b', { domain: 'fin' }), mk('c', { domain: 'china' })];
  const before = rank.rankItems(items, [], { now });
  const liked = rank.rankItems(items, [{ key: 'a', vote: 'like', ts: now, domain: 'biz', channel: 'cha', title: items[0].title }], { now });
  const cleared = rank.rankItems(items, [], { now });
  assert.deepStrictEqual(keys(cleared), keys(before));
  for (const k of keys(before)) assert.strictEqual(score(cleared, k), score(before, k));
  assert.ok(score(liked, 'a') !== score(before, 'a') || keys(liked).join() !== keys(before).join());
});

test('rankItems does not throw on incomplete or unknown records', () => {
  const items = [
    { key: 'ok', title: 'hello world video', domain: 'biz', kind: 'video' },
    { key: 'notitle', domain: 'biz' },
    { key: 'empty', title: '', domain: '' },
    mk('full'),
  ];
  const votes = [
    { key: 'missing-item', vote: 'like', ts: now },
    { key: 'ok', vote: 'unknown-type', ts: now },
    { vote: 'like' },
  ];
  const out = rank.rankItems(items, votes, { now });
  assert.ok(Array.isArray(out));
  assert.ok(out.some((x) => x.key === 'ok'));
  assert.ok(out.some((x) => x.key === 'full'));
});
