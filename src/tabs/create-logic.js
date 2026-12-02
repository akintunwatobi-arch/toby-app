export const STEPS = [
  { key: 'idea', label: 'Idea' },
  { key: 'script', label: 'Script' },
  { key: 'made', label: 'Video made' },
  { key: 'approved', label: 'Approved' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'posted', label: 'Posted' },
];

const PLATFORMS = ['youtube', 'tiktok', 'both'];

export function newVideo(title, platform, created, id) {
  return {
    id,
    title: String(title).trim(),
    steps: Object.fromEntries(STEPS.map((s) => [s.key, false])),
    platform: PLATFORMS.includes(platform) ? platform : 'both',
    created,
  };
}

export function toggleStep(video, key) {
  if (!STEPS.some((s) => s.key === key)) return video;
  return { ...video, steps: { ...video.steps, [key]: !video.steps[key] } };
}

export const progress = (video) => ({ done: STEPS.filter((s) => video.steps[s.key]).length, total: STEPS.length });

export const nextStep = (video) => STEPS.find((s) => !video.steps[s.key]) || null;

export function sortVideos(list) {
  const finished = (v) => progress(v).done === STEPS.length;
  return list
    .map((v, i) => ({ v, i }))
    .sort((a, b) => finished(a.v) - finished(b.v) || b.v.created.localeCompare(a.v.created) || b.i - a.i)
    .map((x) => x.v);
}

// ---- posting checklist (separate from the 6-step pipeline above; old videos without `check` still work) ----
export const CHECKS = [
  { key: 'hook', label: 'Hook' },
  { key: 'title', label: 'Title' },
  { key: 'thumbnail', label: 'Thumbnail' },
  { key: 'caption', label: 'Caption' },
  { key: 'hashtags', label: 'Hashtags' },
  { key: 'time', label: 'Scheduled time' },
];

const checksOf = (v) => (v && v.check && typeof v.check === 'object' && !Array.isArray(v.check) ? v.check : {});

export function toggleCheck(video, key) {
  if (!CHECKS.some((c) => c.key === key)) return video;
  const cur = checksOf(video);
  return { ...video, check: { ...cur, [key]: cur[key] !== true } };
}

export const checkProgress = (video) => ({ done: CHECKS.filter((c) => checksOf(video)[c.key] === true).length, total: CHECKS.length });

// ---- views log: each entry is the view count read off the platform on a date ----
export const VIEW_PLATFORMS = ['youtube', 'tiktok'];

export function parseViews(text) {
  const s = String(text ?? '').replace(/[,\s]/g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

const viewEntries = (video) => (Array.isArray(video?.views) ? video.views : [])
  .filter((e) => e && VIEW_PLATFORMS.includes(e.platform) && Number.isSafeInteger(e.count) && e.count >= 0 && typeof e.date === 'string' && e.date);

export function addViews(video, platform, count, date) {
  if (!VIEW_PLATFORMS.includes(platform) || !Number.isSafeInteger(count) || count < 0 || typeof date !== 'string' || !date) return video;
  return { ...video, views: [...viewEntries(video), { platform, count, date }] };
}

// Counts are running totals, so each platform shows its newest entry (latest date; later entry wins a tie), not a sum.
export function viewsByPlatform(video) {
  const newest = {};
  for (const e of viewEntries(video)) if (!newest[e.platform] || e.date >= newest[e.platform].date) newest[e.platform] = e;
  return Object.fromEntries(VIEW_PLATFORMS.map((p) => [p, newest[p] ? newest[p].count : 0]));
}

export const totalViews = (video) => Object.values(viewsByPlatform(video)).reduce((a, b) => a + b, 0);

// The video with the most views (first one wins a tie); null when nothing has views yet.
export function bestVideo(list) {
  let best = null;
  let top = 0;
  for (const v of list) { const t = totalViews(v); if (t > top) { best = v; top = t; } }
  return best;
}

// ---- quick ideas ----
export function addIdea(ideas, text, date, id) {
  const t = String(text).trim();
  return t ? [...ideas, { id, text: t, date }] : ideas;
}

export const removeIdea = (ideas, id) => ideas.filter((i) => i.id !== id);

export function latestIdeas(ideas, n = 5) {
  return ideas
    .map((v, i) => ({ v, i }))
    .sort((a, b) => b.v.date.localeCompare(a.v.date) || b.i - a.i)
    .slice(0, n)
    .map((x) => x.v);
}

// An idea becomes a new video with the Idea step already ticked.
export const videoFromIdea = (idea, date, id) => toggleStep(newVideo(idea.text, 'both', date, id), 'idea');
