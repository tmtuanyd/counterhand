/**
 * Opens a real shop with a first admin who can sign in. The channels can follow later.
 *   npm run connect -- --shop "Tidewater Bikes" --name "Mara Lindqvist" --email mara@example.com --currency AUD --time-zone Australia/Perth \
 *     --whatsapp <phone number id> --instagram <account id> --page <page id>
 * Needs DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY and APP_URL.
 */
import { parseArgs } from "node:util";
import { shopProfileSchema } from "@/domain/shop";
import type { Channel } from "@/domain/types";
import { closeDatabase } from "@/server/db/client";
import { openShop } from "@/server/opening";

const option = { type: "string" } as const;
const { values } = parseArgs({ options: { shop: option, name: option, email: option, currency: option, "time-zone": option, whatsapp: option, instagram: option, page: option } });
const { shop, name, email, whatsapp, instagram, page } = values;
const appUrl = process.env.APP_URL;
if (!shop || !name || !email || !appUrl) throw new Error("Set APP_URL and give --shop, --name and --email.");
const accounts = Object.entries({ whatsapp, instagram, messenger: page }).flatMap(([channel, externalId]) => (externalId ? [{ channel: channel as Channel, externalId }] : []));

try {
  const path = await openShop({
    shop,
    name,
    email,
    currency: shopProfileSchema.shape.currency.parse(values.currency ?? "USD"),
    timeZone: shopProfileSchema.shape.timeZone.parse(values["time-zone"] ?? "UTC"),
    accounts,
  });
  console.log(`The shop is open. ${name} chooses a password here, once:\n${new URL(path, appUrl).href}`);
} finally {
  await closeDatabase();
}
