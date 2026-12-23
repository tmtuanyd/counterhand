/**
 * Opens a real shop with a first admin who can sign in. The channels can follow later.
 *   npm run connect -- --shop "Tidewater Bikes" --name "Mara Lindqvist" --email mara@example.com --currency AUD --time-zone Australia/Perth \
 *     --whatsapp <phone number id> --instagram <account id> --page <page id>
 * Needs DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY and APP_URL.
 */
import { parseArgs } from "node:util";
import { newShopProfile, shopProfileSchema } from "@/domain/shop";
import type { Channel } from "@/domain/types";
import { closeDatabase, db } from "@/server/db/client";
import { accounts, people } from "@/server/db/schema";
import { insertShop } from "@/server/demo";
import { deleteUser, inviteUser } from "@/server/supabase";

const option = { type: "string" } as const;
const { values } = parseArgs({ options: { shop: option, name: option, email: option, currency: option, "time-zone": option, whatsapp: option, instagram: option, page: option } });
const { shop, name, email, whatsapp, instagram, page } = values;
const appUrl = process.env.APP_URL;
const connected = Object.entries({ whatsapp, instagram, messenger: page }).flatMap(([channel, externalId]) => (externalId ? [{ channel: channel as Channel, externalId }] : []));
if (!shop || !name || !email || !appUrl) throw new Error("Set APP_URL and give --shop, --name and --email.");
const profile = shopProfileSchema.parse(newShopProfile(shop, shopProfileSchema.shape.currency.parse(values.currency ?? "USD"), values["time-zone"] ?? "UTC"));

try {
  const { userId, path } = await inviteUser(email);
  try {
    await db().transaction(async (tx) => {
      const workspaceId = await insertShop(tx, { isDemo: false, profile });
      if (connected.length > 0) await tx.insert(accounts).values(connected.map((account) => ({ ...account, workspaceId, name: account.externalId, transport: "meta" as const })));
      await tx.insert(people).values({ workspaceId, name, role: "admin", authUserId: userId });
    });
  } catch (error) {
    await deleteUser(userId);
    throw error;
  }
  console.log(`The shop is open. ${name} chooses a password here, once:\n${new URL(path, appUrl).href}`);
} finally {
  await closeDatabase();
}
