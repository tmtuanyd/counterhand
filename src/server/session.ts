import "server-only";
import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import type { Actor } from "@/domain/permissions";
import { SESSION_COOKIE } from "@/session-cookie";
import { db } from "./db/client";
import { people, sessions, workspaces } from "./db/schema";
import { createDemo } from "./demo";
import { AppError } from "./errors";
import { signedInUserId } from "./supabase";

const SESSION_MS = 30 * 24 * 3_600_000;

export interface Member extends Actor {
  name: string;
  workspaceId: string;
  isDemo: boolean;
}

/** For the page: opens the shop of whoever is here, and makes a demo shop on a first visit. */
export async function requireMember(): Promise<Member> {
  const member = await findMember();
  if (member) return member;
  const token = await demoToken();
  if (!token) throw new Error("proxy.ts sets the session cookie before any page runs");
  await createDemo(hashToken(token), await clientAddress());
  const created = await findMember();
  if (!created) throw new Error("The demo was not stored");
  return created;
}

/** For the API, which never creates anything: an unknown session means the page in front of it is out of date. */
export async function currentMember(): Promise<Member> {
  const member = await findMember();
  if (!member) throw new AppError("not_signed_in", "This session has ended. Reload the page.");
  return member;
}

const memberFields = { id: people.id, name: people.name, role: people.role, workspaceId: people.workspaceId, isDemo: workspaces.isDemo };

/** A Supabase login comes first. Its role is read here on every request, so a change or a removal counts at once. */
async function findMember(): Promise<Member | null> {
  const userId = await signedInUserId();
  if (userId) {
    const [person] = await db().select(memberFields).from(people).innerJoin(workspaces, eq(workspaces.id, people.workspaceId)).where(eq(people.authUserId, userId));
    if (person) return person;
  }
  const token = await demoToken();
  if (!token) return null;
  const [visitor] = await db()
    .select(memberFields)
    .from(sessions)
    .innerJoin(people, eq(people.id, sessions.personId))
    .innerJoin(workspaces, eq(workspaces.id, sessions.workspaceId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.createdAt, new Date(Date.now() - SESSION_MS))));
  return visitor ?? null;
}

/** Only for the demo, where one visitor plays the whole team. */
export async function switchPerson(member: Member, personId: string): Promise<void> {
  if (!member.isDemo) throw new AppError("not_allowed", "Sign in with your own link.");
  const [person] = await db()
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.id, personId), eq(people.workspaceId, member.workspaceId)));
  const token = await demoToken();
  if (!person || !token) throw new AppError("not_found", "There is no such person in this shop.");
  await db()
    .update(sessions)
    .set({ personId: person.id })
    .where(eq(sessions.tokenHash, hashToken(token)));
}

/** Deletes the visitor's demo shop. The next page load makes a new one. */
export async function resetDemo(member: Member): Promise<void> {
  if (!member.isDemo) throw new AppError("not_allowed", "Only the demo can start over.");
  await db().delete(workspaces).where(eq(workspaces.id, member.workspaceId));
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function demoToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Trusts the proxy in front of the app to set this header, as Vercel, Fly and Render do. */
async function clientAddress(): Promise<string | null> {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}
