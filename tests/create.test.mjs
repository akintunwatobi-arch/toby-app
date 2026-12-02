import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, nextStep, progress, sortVideos, toggleStep, newVideo,
  CHECKS, toggleCheck, checkProgress, parseViews, addViews, viewsByPlatform, totalViews, bestVideo,
  addIdea, removeIdea, latestIdeas, videoFromIdea } from '../src/tabs/create-logic.js';

const vid = (id, created, done = []) => ({ id, title: id, platform: 'both', created,
  steps: Object.fromEntries(STEPS.map((s) => [s.key, done.includes(s.key)])) });

test('STEPS are the six pipeline steps in order', () => {
  assert.deepEqual(STEPS.map((s) => s.label), ['Idea', 'Script', 'Video made', 'Approved', 'Scheduled', 'Posted']);
});

test('newVideo starts with nothing done and trims the title', () => {
  const v = newVideo('  Cool facts  ', 'youtube', '2026-12-01', 'x1');
  assert.deepEqual(v, { id: 'x1', title: 'Cool facts', platform: 'youtube', created: '2026-12-01',
    steps: { idea: false, script: false, made: false, approved: false, scheduled: false, posted: false } });
});

test('newVideo falls back to "both" for an unknown platform', () => {
  assert.equal(newVideo('a', 'vimeo', '2026-12-01', 'x').platform, 'both');
});

test('toggleStep flips one step and does not mutate the original', () => {
  const v = vid('a', '2026-12-01');
  const t = toggleStep(v, 'script');
  assert.equal(t.steps.script, true);
  assert.equal(v.steps.script, false);
  assert.equal(toggleStep(t, 'script').steps.script, false);
});

test('toggleStep ignores unknown steps', () => {
  const v = vid('a', '2026-12-01');
  assert.deepEqual(toggleStep(v, 'bogus'), v);
});

test('progress counts done steps out of 6', () => {
  assert.deepEqual(progress(vid('a', 'd')), { done: 0, total: 6 });
  assert.deepEqual(progress(vid('a', 'd', ['idea', 'script', 'posted'])), { done: 3, total: 6 });
});

test('nextStep is the first unchecked step, or null when finished', () => {
  assert.equal(nextStep(vid('a', 'd')).label, 'Idea');
  assert.equal(nextStep(vid('a', 'd', ['idea', 'made'])).key, 'script');
  assert.equal(nextStep(vid('a', 'd', STEPS.map((s) => s.key))), null);
});

test('sortVideos puts unfinished first, newest first', () => {
  const all = STEPS.map((s) => s.key);
  const list = [vid('old', '2026-11-01'), vid('doneNew', '2026-12-05', all), vid('new', '2026-12-01'), vid('doneOld', '2026-10-01', all)];
  assert.deepEqual(sortVideos(list).map((v) => v.id), ['new', 'old', 'doneNew', 'doneOld']);
});

test('sortVideos: same day keeps the later-added one first, and does not mutate', () => {
  const list = [vid('a', '2026-12-01'), vid('b', '2026-12-01')];
  assert.deepEqual(sortVideos(list).map((v) => v.id), ['b', 'a']);
  assert.deepEqual(list.map((v) => v.id), ['a', 'b']);
});

test('checklist has the six posting items; toggling counts and does not mutate', () => {
  assert.deepEqual(CHECKS.map((c) => c.label), ['Hook', 'Title', 'Thumbnail', 'Caption', 'Hashtags', 'Scheduled time']);
  const v = vid('a', 'd');
  assert.deepEqual(checkProgress(v), { done: 0, total: 6 });
  const t = toggleCheck(toggleCheck(v, 'hook'), 'time');
  assert.deepEqual(checkProgress(t), { done: 2, total: 6 });
  assert.equal(v.check, undefined);
  assert.equal(toggleCheck(t, 'hook').check.hook, false);
  assert.deepEqual(toggleCheck(v, 'bogus'), v);
});

test('checklist survives a corrupt check value', () => {
  assert.deepEqual(checkProgress({ ...vid('a', 'd'), check: [1, 2] }), { done: 0, total: 6 });
  assert.equal(toggleCheck({ ...vid('a', 'd'), check: 'x' }, 'title').check.title, true);
});

test('parseViews accepts whole numbers with commas and rejects the rest', () => {
  assert.equal(parseViews('1,200'), 1200);
  assert.equal(parseViews(' 0 '), 0);
  for (const bad of ['', 'abc', '-5', '1.5', '12k', null, undefined, '99999999999999999999']) assert.equal(parseViews(bad), null);
});

test('views: each platform uses its newest entry, total adds the platforms', () => {
  let v = vid('a', 'd');
  assert.equal(totalViews(v), 0);
  v = addViews(v, 'youtube', 100, '2026-12-01');
  v = addViews(v, 'youtube', 450, '2026-12-03');
  v = addViews(v, 'tiktok', 50, '2026-12-02');
  assert.deepEqual(viewsByPlatform(v), { youtube: 450, tiktok: 50 });
  assert.equal(totalViews(v), 500);
  v = addViews(v, 'youtube', 300, '2026-12-02');
  assert.equal(viewsByPlatform(v).youtube, 450);
  v = addViews(v, 'youtube', 460, '2026-12-03');
  assert.equal(viewsByPlatform(v).youtube, 460);
});

test('addViews ignores bad input and does not mutate', () => {
  const v = vid('a', 'd');
  for (const args of [['vimeo', 5, '2026-12-01'], ['youtube', -1, '2026-12-01'], ['youtube', 1.5, '2026-12-01'], ['youtube', NaN, '2026-12-01'], ['youtube', 5, ''], ['youtube', 5, null]]) {
    assert.equal(addViews(v, ...args), v);
  }
  addViews(v, 'tiktok', 5, '2026-12-01');
  assert.equal(v.views, undefined);
});

test('views ignore junk stored entries', () => {
  const v = { ...vid('a', 'd'), views: [null, { platform: 'x', count: 5, date: 'd' }, { platform: 'tiktok', count: '9', date: 'd' }, { platform: 'tiktok', count: 7, date: '2026-12-01' }] };
  assert.equal(totalViews(v), 7);
  assert.equal(totalViews({ ...vid('a', 'd'), views: 'nope' }), 0);
});

test('bestVideo names the most-viewed video, null when none has views', () => {
  const a = addViews(vid('a', 'd'), 'youtube', 10, 'x1');
  const b = addViews(addViews(vid('b', 'd'), 'youtube', 5, 'x1'), 'tiktok', 20, 'x1');
  const c = addViews(vid('c', 'd'), 'tiktok', 25, 'x1');
  assert.equal(bestVideo([a, b, c]).id, 'b');
  assert.equal(bestVideo([a, c, b]).id, 'c');
  assert.equal(bestVideo([vid('z', 'd')]), null);
  assert.equal(bestVideo([]), null);
});

test('ideas: add trims, ignores blanks, removes by id, shows newest first and limits', () => {
  let ideas = addIdea([], '  owls  ', '2026-12-01', 'i1');
  assert.deepEqual(ideas, [{ id: 'i1', text: 'owls', date: '2026-12-01' }]);
  assert.equal(addIdea(ideas, '   ', '2026-12-01', 'i2'), ideas);
  ideas = addIdea(ideas, 'bats', '2026-12-01', 'i2');
  ideas = addIdea(ideas, 'old', '2026-11-01', 'i3');
  assert.deepEqual(latestIdeas(ideas).map((i) => i.id), ['i2', 'i1', 'i3']);
  assert.deepEqual(latestIdeas(ideas, 2).map((i) => i.id), ['i2', 'i1']);
  assert.deepEqual(removeIdea(ideas, 'i1').map((i) => i.id), ['i2', 'i3']);
  assert.equal(ideas.length, 3);
});

test('videoFromIdea makes a new video titled from the idea with Idea ticked', () => {
  const v = videoFromIdea({ id: 'i1', text: 'owls', date: '2026-11-01' }, '2026-12-01', 'v1');
  assert.equal(v.title, 'owls');
  assert.equal(v.created, '2026-12-01');
  assert.equal(v.id, 'v1');
  assert.deepEqual(progress(v), { done: 1, total: 6 });
  assert.equal(v.steps.idea, true);
});
