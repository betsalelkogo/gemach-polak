export const MAX_LOAN_DAYS = 14;

export function todayInIsrael(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function daysInclusive(start: string, end: string) {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  return Math.round((to - from) / 86400000) + 1;
}

export function rangesOverlap(start: string, end: string, otherStart: string, otherEnd: string) {
  return start <= otherEnd && otherStart <= end;
}

export function formatRange(start?: string, end?: string) {
  if (!start) return "בלי תאריך";
  const label = (value: string) =>
    new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric" }).format(new Date(`${value}T12:00:00`));
  if (!end || start === end) return label(start);
  return `${label(start)} עד ${label(end)}`;
}
