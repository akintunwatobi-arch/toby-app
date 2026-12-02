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
