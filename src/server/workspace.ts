import "server-only";
import { eq, sql } from "drizzle-orm";
import type { ShopProfile } from "@/domain/shop";
import type { Executor } from "./db/client";
import { workspaces } from "./db/schema";

/** The shop's own words about itself, and its current time. In the demo time runs ahead and can be moved forward. */
export async function readShop(db: Executor, workspaceId: string): Promise<{ profile: ShopProfile; now: Date }> {
  const [workspace] = await db.select({ profile: workspaces.profile, offset: workspaces.clockOffsetMs }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!workspace) throw new Error("No such workspace");
  return { profile: workspace.profile, now: new Date(Date.now() + workspace.offset) };
}

export async function shopNow(db: Executor, workspaceId: string): Promise<Date> {
  return (await readShop(db, workspaceId)).now;
}

/** Call after every change that a screen shows. */
export async function touch(db: Executor, workspaceId: string): Promise<void> {
  await db
    .update(workspaces)
    .set({ revision: sql`${workspaces.revision} + 1` })
    .where(eq(workspaces.id, workspaceId));
}
