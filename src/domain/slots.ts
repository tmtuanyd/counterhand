import { atShopHour, formatShopTime, shopDayStart } from "./time";
import { DAY, HOUR } from "./types";

const TIMES = [10, 11.5, 14, 15.5];
const OPEN_DAYS_SHOWN = 4;

/** Tuesday to Saturday. */
function isOpen(day: Date): boolean {
  const weekday = new Date(day.getTime() + 8 * HOUR).getUTCDay();
  return weekday >= 2 && weekday <= 6;
}

export interface Slot {
  startsAt: string;
  label: string;
}

/** Free times on the next open days, from tomorrow on, so the shop can prepare. */
export function freeSlots(now: Date, taken: readonly Date[]): Slot[] {
  const busy = new Set(taken.map((at) => at.getTime()));
  const slots: Slot[] = [];
  let openDays = 0;
  for (let offset = 1; openDays < OPEN_DAYS_SHOWN; offset += 1) {
    const day = new Date(shopDayStart(now).getTime() + offset * DAY);
    if (!isOpen(day)) continue;
    openDays += 1;
    for (const hour of TIMES) {
      const at = atShopHour(day, hour);
      if (!busy.has(at.getTime())) slots.push({ startsAt: at.toISOString(), label: formatShopTime(at) });
    }
  }
  return slots;
}
