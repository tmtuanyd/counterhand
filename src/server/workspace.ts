import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Executor } from "./db/client";
import { workspaces } from "./db/schema";

/** The shop's current time. In the demo it runs ahead of real time and can be moved forward. */
export async function shopNow(db: Executor, workspaceId: string): Promise<Date> {
  const [workspace] = await db.select({ offset: workspaces.clockOffsetMs }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!workspace) throw new Error("No such workspace");
  return new Date(Date.now() + workspace.offset);
}

/** Call after every change that a screen shows. */
export async function touch(db: Executor, workspaceId: string): Promise<void> {
  await db
    .update(workspaces)
    .set({ revision: sql`${workspaces.revision} + 1` })
    .where(eq(workspaces.id, workspaceId));
}
