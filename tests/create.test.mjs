import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, nextStep, progress, sortVideos, toggleStep, newVideo } from '../src/tabs/create-logic.js';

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
