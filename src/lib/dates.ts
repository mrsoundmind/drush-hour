// Every edition is keyed by its UTC date. It locks at 06:30 UTC and goes out at 07:00 UTC.
export const LOCK_TIME_UTC = "06:30";

export function utcDate(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return utcDate(d);
}

export function lockMoment(isoDate: string): Date {
  return new Date(`${isoDate}T${LOCK_TIME_UTC}:00Z`);
}

export function isLocked(isoDate: string, now: Date = new Date()): boolean {
  return now >= lockMoment(isoDate);
}

const longDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const shortDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const timeOnly = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// "Fri 5 Dec", for tight spaces such as the bid panel in the menu.
export function formatDayMonth(isoDate: string): string {
  return dayMonth.format(new Date(`${isoDate}T12:00:00Z`));
}

export function formatLongDate(isoDate: string): string {
  return longDate.format(new Date(`${isoDate}T12:00:00Z`));
}

export function formatShortDate(d: Date | string): string {
  return shortDate.format(typeof d === "string" ? new Date(d) : d);
}

export function formatTime(d: Date): string {
  return `${timeOnly.format(d)} UTC`;
}

// AA-03: sources older than two years are flagged as possibly out of date.
export function isOlderThanTwoYears(d: Date | string, now: Date = new Date()): boolean {
  const then = typeof d === "string" ? new Date(d) : d;
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 2);
  return then < cutoff;
}

// Sponsored slot (SP-01, SP-03): the highest bid at 00:00 UTC wins and its line goes up by itself. Bidding for a day closes at exactly 00:00 UTC on that day, the moment its
// line starts, and the line runs until the day ends at 00:00 UTC the next day. There is no soft close.
export const BID_CLOSE_UTC = "00:00";

export function bidCloseMoment(isoDate: string): Date {
  return new Date(`${isoDate}T${BID_CLOSE_UTC}:00Z`);
}

// When a day's line comes down by itself: the start of the next day.
export function slotEndMoment(isoDate: string): Date {
  return bidCloseMoment(addDays(isoDate, 1));
}
