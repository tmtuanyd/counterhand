import { z } from "zod";
import { CURRENCIES } from "./money";
import { isTimeZone } from "./time";

const text = (max: number) => z.string().trim().min(1).max(max);

/** What an owner says about the shop. The assistant, the calendar and every price on the screen follow it. */
export const shopProfileSchema = z.object({
  name: text(60),
  /** Read by the assistant: what the shop sells, where it is, how it wants to sound. */
  about: z.string().trim().max(1500),
  currency: z.enum(CURRENCIES),
  timeZone: z.string().refine(isTimeZone, "This time zone does not exist."),
  /** Null when the shop does not deliver. */
  deliveryFee: z.number().min(0).max(1_000_000_000).multipleOf(0.01).nullable(),
  /** What customers come in for, such as "test ride". Null when they can only book a call. */
  visitName: text(40).nullable(),
  /** 0 is Sunday. */
  bookingDays: z.array(z.number().int().min(0).max(6)).max(7),
  bookingTimes: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Write times as 09:30.")).max(12),
});
export type ShopProfile = z.infer<typeof shopProfileSchema>;

export const PRODUCT_LIMIT = 500;

/** What an owner writes about one product. */
export const productSchema = z.object({
  name: text(80),
  summary: z.string().trim().max(300),
  price: z.number().positive().max(1_000_000_000).multipleOf(0.01),
  details: z.array(z.object({ label: text(40), value: text(120) })).max(12),
  /** Null when it never runs out. */
  stock: z.number().int().min(0).max(1_000_000).nullable(),
});
export type NewProduct = z.infer<typeof productSchema>;

/** For a new shop, until its owner has filled in the rest. */
export function newShopProfile(name: string, currency: ShopProfile["currency"], timeZone: string): ShopProfile {
  return { name, about: "", currency, timeZone, deliveryFee: null, visitName: null, bookingDays: [1, 2, 3, 4, 5], bookingTimes: ["10:00", "14:00", "16:00"] };
}
