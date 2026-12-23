import { DAY, HOUR } from "./types";

/** The shop is in Perth, which has no daylight saving, so a fixed offset is exact. */
const SHOP_OFFSET = 8 * HOUR;
export const SHOP_TIME_ZONE = "Australia/Perth";

/** Midnight of the shop's day that contains `at`. */
export function shopDayStart(at: Date): Date {
  return new Date(Math.floor((at.getTime() + SHOP_OFFSET) / DAY) * DAY - SHOP_OFFSET);
}

export function atShopHour(day: Date, hour: number): Date {
  return new Date(shopDayStart(day).getTime() + hour * HOUR);
}

export function shopHour(at: Date): number {
  return (at.getTime() - shopDayStart(at).getTime()) / HOUR;
}

const longFormat = new Intl.DateTimeFormat("en-AU", {
  timeZone: SHOP_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "Thursday 4 February, 10:00 am" */
export function formatShopTime(at: Date): string {
  const part = Object.fromEntries(longFormat.formatToParts(at).map(({ type, value }) => [type, value]));
  return `${part.weekday} ${part.day} ${part.month}, ${part.hour}:${part.minute} ${part.dayPeriod}`;
}

const timeFormat = new Intl.DateTimeFormat("en-AU", { timeZone: SHOP_TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true });
const dayFormat = new Intl.DateTimeFormat("en-AU", { timeZone: SHOP_TIME_ZONE, weekday: "short", day: "numeric", month: "short" });

/** "9:12 am" */
export function formatTime(at: Date): string {
  return timeFormat.format(at);
}

/** "Tue 2 Feb" */
export function formatDay(at: Date): string {
  return dayFormat.format(at).replace(",", "");
}

/** The time for today, the day for anything else. */
export function formatWhen(at: Date, now: Date): string {
  return shopDayStart(at).getTime() === shopDayStart(now).getTime() ? formatTime(at) : formatDay(at);
}

/** "8 s", "12 min", "3 h" */
export function formatDuration(seconds: number): string {
  if (seconds < 90) return `${Math.round(seconds)} s`;
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3600)} h`;
}
