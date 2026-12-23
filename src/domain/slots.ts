import type { ShopProfile } from "./shop";
import { atShopHour, formatShopTime, shopWeekday } from "./time";

const OPEN_DAYS_SHOWN = 4;
/** Enough to find four days in a shop that takes bookings on one day a week. */
const DAYS_AHEAD = 28;

export interface Slot {
  startsAt: string;
  label: string;
}

/** Free times on the next booking days, from tomorrow on, so the shop can prepare. */
export function freeSlots(now: Date, taken: readonly Date[], { timeZone, bookingDays, bookingTimes }: Pick<ShopProfile, "timeZone" | "bookingDays" | "bookingTimes">): Slot[] {
  const busy = new Set(taken.map((at) => at.getTime()));
  const hours = bookingTimes.map((time) => Number(time.slice(0, 2)) + Number(time.slice(3)) / 60).sort((a, b) => a - b);
  const slots: Slot[] = [];
  let openDays = 0;
  for (let daysLater = 1; daysLater <= DAYS_AHEAD && openDays < OPEN_DAYS_SHOWN; daysLater += 1) {
    if (!bookingDays.includes(shopWeekday(atShopHour(now, 12, timeZone, daysLater), timeZone))) continue;
    openDays += 1;
    for (const hour of hours) {
      const at = atShopHour(now, hour, timeZone, daysLater);
      if (!busy.has(at.getTime())) slots.push({ startsAt: at.toISOString(), label: formatShopTime(at, timeZone) });
    }
  }
  return slots;
}
