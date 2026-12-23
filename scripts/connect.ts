/**
 * Opens a real shop: its Meta accounts, and a first admin who can sign in.
 *   npm run connect -- --name "Mara Lindqvist" --email mara@example.com --whatsapp <phone number id> --instagram <account id> --page <page id>
 * Needs DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY and APP_URL. The catalogue starts with the sample bikes.
 */
import { parseArgs } from "node:util";
import type { Channel } from "@/domain/types";
import { closeDatabase, db } from "@/server/db/client";
import { accounts, people } from "@/server/db/schema";
import { insertShop } from "@/server/demo";
import { deleteUser, inviteUser } from "@/server/supabase";

const { values } = parseArgs({ options: { name: { type: "string" }, email: { type: "string" }, whatsapp: { type: "string" }, instagram: { type: "string" }, page: { type: "string" } } });
const { name, email, whatsapp, instagram, page } = values;
const appUrl = process.env.APP_URL;
const connected = Object.entries({ whatsapp, instagram, messenger: page }).flatMap(([channel, externalId]) => (externalId ? [{ channel: channel as Channel, externalId }] : []));
if (!name || !email || !appUrl || connected.length === 0) throw new Error("Set APP_URL and give --name, --email and at least one of --whatsapp, --instagram, --page.");

try {
  const { userId, path } = await inviteUser(email);
  try {
    await db().transaction(async (tx) => {
      const workspaceId = await insertShop(tx, { isDemo: false });
      await tx.insert(accounts).values(connected.map((account) => ({ ...account, workspaceId, name: account.externalId, transport: "meta" as const })));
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
