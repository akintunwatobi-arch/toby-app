import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeAgo, httpsLink, cleanItems, topicItems } from '../src/tabs/news-logic.js';

const now = new Date('2026-12-02T12:00:00Z');
const ago = (ms) => new Date(now - ms).toISOString();

test('timeAgo buckets', () => {
  assert.equal(timeAgo(ago(20e3), now), 'just now');
  assert.equal(timeAgo(ago(5 * 60e3), now), '5 min ago');
  assert.equal(timeAgo(ago(60 * 60e3), now), '1 hour ago');
  assert.equal(timeAgo(ago(3 * 3600e3), now), '3 hours ago');
  assert.equal(timeAgo(ago(24 * 3600e3), now), '1 day ago');
  assert.equal(timeAgo(ago(4 * 86400e3), now), '4 days ago');
});
test('timeAgo handles bad and future dates', () => {
  assert.equal(timeAgo('nope', now), '');
  assert.equal(timeAgo(undefined, now), '');
  assert.equal(timeAgo(ago(-5 * 60e3), now), 'just now');
});
test('httpsLink only allows https', () => {
  assert.equal(httpsLink('https://a.com/x'), 'https://a.com/x');
  assert.equal(httpsLink('http://a.com'), null);
  assert.equal(httpsLink('javascript:alert(1)'), null);
  assert.equal(httpsLink(5), null);
});
test('cleanItems drops malformed entries', () => {
  const out = cleanItems([{ title: 'A', source: 'S', link: 'https://x', published: 'p' }, null, 3, { source: 'no title' }, { title: '' }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].title, 'A');
  assert.deepEqual(cleanItems('x'), []);
});
test('topicItems tolerates a broken feed', () => {
  assert.deepEqual(topicItems(null, 'tech'), []);
  assert.deepEqual(topicItems({ news: 4 }, 'tech'), []);
  assert.equal(topicItems({ news: { tech: [{ title: 'T' }] } }, 'tech').length, 1);
});
