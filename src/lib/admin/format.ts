// Admin times, always in UTC (the newsroom's clock).
const dayTime = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
const dateTimeYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
const timeOnly = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
const dayHeading = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const dayHeadingYear = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const sameUtcDay = (a: Date, b: Date) => a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);

// "Fri 4 Dec, 07:00 UTC"
export function whenUtc(d: Date): string {
  return `${dayTime.format(d).replace(/ at /, ", ")} UTC`;
}

// "14:08" today, "3 Dec, 08:40" on other days, "3 Dec 2020, 12:00" in other years.
export function shortWhen(d: Date, now: Date): string {
  if (sameUtcDay(d, now)) return timeOnly.format(d);
  return (d.getUTCFullYear() === now.getUTCFullYear() ? dateTime : dateTimeYear).format(d).replace(/ at /, ", ");
}

export function clock(d: Date): string {
  return timeOnly.format(d);
}

export function dayMonthOnly(d: Date): string {
  return dayMonth.format(d);
}

// Activity headings: Today, Yesterday, then the date.
export function dayLabel(d: Date, now: Date): string {
  if (sameUtcDay(d, now)) return "Today";
  if (sameUtcDay(d, new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return d.getUTCFullYear() === now.getUTCFullYear() ? dayHeading.format(d) : dayHeadingYear.format(d);
}

// For <input type="datetime-local">, read as UTC.
export function toLocalInput(d: Date | null): string {
  return d ? d.toISOString().slice(0, 16) : "";
}

export function fromLocalInput(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// The when/by line on an article row and on the Edit form.
export function describeWhen(
  a: { status: "live" | "scheduled" | "draft" | "ready" | "review"; publishedAt: Date | null; updatedAt: Date; createdAt: Date; author: string; byClaude: boolean; claudeRunId: number | null },
  now: Date,
): string {
  const by = a.byClaude && a.claudeRunId ? `run #${a.claudeRunId}` : a.author;
  switch (a.status) {
    case "live":
      return a.publishedAt ? `Live since ${shortWhen(a.publishedAt, now)} · ${by}` : `Live · ${by}`;
    case "scheduled":
      return `Goes live ${whenUtc(a.publishedAt!)} · ${by}`;
    case "review":
      return `Drafted ${shortWhen(a.createdAt, now)} · ${by}`;
    case "ready":
      return `Ready for an edition · saved ${shortWhen(a.updatedAt, now)} · ${by}`;
    default:
      return `Saved ${shortWhen(a.updatedAt, now)} · ${by}`;
  }
}
