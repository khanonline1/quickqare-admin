const DAY = 86_400_000;
const IST = 330 * 60_000;
export const indiaDate = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
export const fmtDate = (d: Date) => d.toLocaleDateString("en-IN", {
  timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric"
});

export const presets = {
  today: "Today", yesterday: "Yesterday", "7d": "Last 7 Days", "30d": "Last 30 Days",
  month: "This Month", year: "This Year", custom: "Custom"
} as const;
export type Preset = keyof typeof presets;
export type DateRange = { key: Preset; start: Date; end: Date; label: string };

export function customRange(from: string, to: string): DateRange | null {
  const start = new Date(from + "T00:00:00+05:30");
  const end = new Date(to + "T23:59:59.999+05:30");
  if (!(start <= end) || indiaDate(start) !== from || indiaDate(end) !== to) return null;
  return { key: "custom", start, end, label: `${from} to ${to}` };
}

export function resolvePreset(key: Exclude<Preset, "custom">, now = new Date()): DateRange {
  const date = indiaDate(now);
  const midnight = Date.parse(date + "T00:00:00+05:30");
  const daysBack = key === "7d" ? 6 : key === "30d" ? 29 : key === "yesterday" ? 1 : 0;
  let start = new Date(midnight - daysBack * DAY);
  if (key === "month") start = new Date(date.slice(0, 7) + "-01T00:00:00+05:30");
  if (key === "year") start = new Date(date.slice(0, 4) + "-01-01T00:00:00+05:30");
  const end = new Date(midnight + (key === "yesterday" ? 0 : DAY) - 1);
  return { key, start, end, label: presets[key] };
}

export function rangeQuery(range: DateRange) {
  return `start=${range.start.toISOString()}&end=${range.end.toISOString()}`;
}
