import "server-only";
import { eq, sql } from "drizzle-orm";
import { newShopProfile, type ShopProfile } from "@/domain/shop";
import type { Channel } from "@/domain/types";
import { db } from "./db/client";
import { accounts, people, workspaces } from "./db/schema";
import { insertShop } from "./demo";
import { env } from "./env";
import { AppError } from "./errors";
import { deleteUser, inviteUser } from "./supabase";

export interface NewShop {
  shop: string;
  name: string;
  email: string;
  currency: ShopProfile["currency"];
  timeZone: string;
  /** Accounts that use the Meta app from the environment. */
  accounts?: { channel: Channel; externalId: string }[];
}

/** Opens an empty shop with its first admin. Returns the path where that admin chooses a password, once. */
export async function openShop({ shop, name, email, currency, timeZone, accounts: connected = [] }: NewShop): Promise<string> {
  const { userId, path } = await inviteUser(email);
  try {
    await db().transaction(async (tx) => {
      // Counting and inserting must not interleave.
      await tx.execute(sql`select pg_advisory_xact_lock(720410)`);
      const [total] = await tx.select({ count: sql<number>`count(*)::int` }).from(workspaces).where(eq(workspaces.isDemo, false));
      if ((total?.count ?? 0) >= env.SHOP_LIMIT) throw new AppError("too_many", "There is no room for another shop here right now.");
      const workspaceId = await insertShop(tx, { isDemo: false, profile: newShopProfile(shop, currency, timeZone) });
      if (connected.length > 0) await tx.insert(accounts).values(connected.map((account) => ({ ...account, workspaceId, name: account.externalId, transport: "meta" as const })));
      await tx.insert(people).values({ workspaceId, name, role: "admin", authUserId: userId });
    });
  } catch (error) {
    // A login without a shop sees nothing, and its email address would stay taken.
    await deleteUser(userId);
    throw error;
  }
  return path;
}
