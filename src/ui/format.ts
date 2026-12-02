const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function relativeTime(ts: number, now: number = Date.now()): string {
  const d = Math.max(0, now - ts);
  if (d < MIN) {
    return 'just now';
  }
  if (d < HOUR) {
    const m = Math.floor(d / MIN);
    return `${m} min ago`;
  }
  if (d < DAY) {
    const h = Math.floor(d / HOUR);
    return `${h} hour${h === 1 ? '' : 's'} ago`;
  }
  const days = Math.floor(d / DAY);
  if (days === 1) {
    return 'yesterday';
  }
  if (days < 60) {
    return `${days} days ago`;
  }
  const months = Math.floor(days / 30);
  if (months < 24) {
    return `${months} months ago`;
  }
  return `${Math.floor(days / 365)} years ago`;
}

export function daysSince(ts: number, now: number = Date.now()): number {
  return Math.floor(Math.max(0, now - ts) / DAY);
}
