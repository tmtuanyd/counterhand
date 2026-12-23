import { DAY, HOUR } from "./types";

const clocks = new Map<string, Intl.DateTimeFormat>();

function clock(timeZone: string): Intl.DateTimeFormat {
  const known = clocks.get(timeZone);
  if (known) return known;
  const made = new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  clocks.set(timeZone, made);
  return made;
}

export function isTimeZone(name: string): boolean {
  try {
    clock(name);
    return true;
  } catch {
    return false;
  }
}

/** What the clock on the shop's wall says, as a date whose UTC fields hold it. */
function wall(at: Date, timeZone: string): Date {
  const part = Object.fromEntries(clock(timeZone).formatToParts(at).map(({ type, value }) => [type, Number(value)]));
  return new Date(Date.UTC(part.year ?? 0, (part.month ?? 1) - 1, part.day, part.hour, part.minute, part.second));
}

const offset = (at: Date, timeZone: string): number => wall(at, timeZone).getTime() - Math.floor(at.getTime() / 1000) * 1000;

/** The moment the shop's clock shows `hour` (9.5 is half past nine), on the day of `day` or some days later. */
export function atShopHour(day: Date, hour: number, timeZone: string, daysLater = 0): Date {
  const shown = Math.floor(wall(day, timeZone).getTime() / DAY) * DAY + daysLater * DAY + hour * HOUR;
  // The offset depends on the moment we are looking for. The second look is right on the days the clocks change.
  const guess = new Date(shown - offset(new Date(shown), timeZone));
  return new Date(shown - offset(guess, timeZone));
}

/** Midnight of the shop's day that contains `at`. */
export function shopDayStart(at: Date, timeZone: string): Date {
  return atShopHour(at, 0, timeZone);
}

export function shopHour(at: Date, timeZone: string): number {
  return (wall(at, timeZone).getTime() % DAY) / HOUR;
}

/** 0 is Sunday. */
export function shopWeekday(at: Date, timeZone: string): number {
  return wall(at, timeZone).getUTCDay();
}

const formats = new Map<string, Intl.DateTimeFormat>();

function format(timeZone: string, name: "long" | "time" | "day"): Intl.DateTimeFormat {
  const key = `${name} ${timeZone}`;
  const known = formats.get(key);
  if (known) return known;
  const made = new Intl.DateTimeFormat("en-AU", { timeZone, ...FIELDS[name] });
  formats.set(key, made);
  return made;
}

const FIELDS = {
  long: { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true },
  time: { hour: "numeric", minute: "2-digit", hour12: true },
  day: { weekday: "short", day: "numeric", month: "short" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/** "Thursday 4 February, 10:00 am" */
export function formatShopTime(at: Date, timeZone: string): string {
  const part = Object.fromEntries(format(timeZone, "long").formatToParts(at).map(({ type, value }) => [type, value]));
  return `${part.weekday} ${part.day} ${part.month}, ${part.hour}:${part.minute} ${part.dayPeriod}`;
}

/** "9:12 am" */
export function formatTime(at: Date, timeZone: string): string {
  return format(timeZone, "time").format(at);
}

/** "Tue 2 Feb" */
export function formatDay(at: Date, timeZone: string): string {
  return format(timeZone, "day").format(at).replace(",", "");
}

/** The time for today, the day for anything else. */
export function formatWhen(at: Date, now: Date, timeZone: string): string {
  return shopDayStart(at, timeZone).getTime() === shopDayStart(now, timeZone).getTime() ? formatTime(at, timeZone) : formatDay(at, timeZone);
}

/** "8 s", "12 min", "3 h" */
export function formatDuration(seconds: number): string {
  if (seconds < 90) return `${Math.round(seconds)} s`;
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3600)} h`;
}
