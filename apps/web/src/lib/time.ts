export function formatTimeAgo(d: Date) {
  const seconds = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function toDate(value: Date | string | number) {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isFinite(d.getTime()) ? d : null;
}

// Deterministic formatting (UTC) to avoid Next.js hydration mismatches when
// server and client have different locales/timezones.
export function formatUtcYmd(value: Date | string | number) {
  const d = toDate(value);
  if (!d) return "";
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function formatUtcHm(value: Date | string | number) {
  const d = toDate(value);
  if (!d) return "";
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

export function formatUtcYmdHm(value: Date | string | number) {
  const d = toDate(value);
  if (!d) return "";
  return `${formatUtcYmd(d)} ${formatUtcHm(d)}`;
}
