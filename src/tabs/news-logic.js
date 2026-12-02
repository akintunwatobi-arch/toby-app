export function timeAgo(iso, now = new Date()) {
  const t = Date.parse(iso);
  if (typeof iso !== 'string' || Number.isNaN(t)) return '';
  const mins = Math.floor((now - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export const httpsLink = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null);

export function cleanItems(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((x) => x && typeof x === 'object' && typeof x.title === 'string' && x.title.trim())
    .map((x) => ({ title: x.title, source: typeof x.source === 'string' ? x.source : '', link: x.link, published: x.published }));
}

export function topicItems(feed, topic) {
  const news = feed && typeof feed === 'object' ? feed.news : null;
  return cleanItems(news && typeof news === 'object' ? news[topic] : null);
}
