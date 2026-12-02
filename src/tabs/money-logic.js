const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const num = (v) => typeof v === 'number' && Number.isFinite(v);

export const formatMoney = (n) => (num(n) ? usd.format(n) : '');

export function parseAmount(text) {
  const s = String(text ?? '').trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function goalPercent(saved, target) {
  if (!num(saved) || !num(target) || target <= 0) return 0;
  return Math.min(100, Math.max(0, (saved / target) * 100));
}

export function formatChange(pct) {
  if (!num(pct)) return '';
  const v = Math.abs(pct).toFixed(2);
  if (Number(v) === 0) return '0.00%';
  return pct > 0 ? `▲ +${v}%` : `▼ -${v}%`;
}

export function cleanMoney(m) {
  const o = m && typeof m === 'object' ? m : {};
  const g = o.goal && typeof o.goal === 'object' ? o.goal : null;
  return {
    netWorth: num(o.netWorth) ? o.netWorth : null,
    goal: g && typeof g.name === 'string' && num(g.target) ? { name: g.name, target: g.target, saved: num(g.saved) ? g.saved : 0 } : null,
  };
}
