import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { ReplayDriver } from "@/agent/drivers/replay";
import { findRecording } from "@/agent/recordings";
import { SCRIPTS } from "@/agent/scripts";
import { respond } from "./assistant";
import { closeDatabase, db } from "./db/client";
import { accounts, contacts, conversations, messages, people, runs, sessions, workspaces } from "./db/schema";
import { createDemo } from "./demo";
import { writeAsCustomer } from "./simulator";
import { handleWebhooks } from "./webhooks";

afterAll(async () => {
  await db().delete(workspaces);
  await closeDatabase();
});

/** A change to the catalogue, a tool or the calendar can make the recorded words wrong. This finds out before a visitor does. */
describe("recorded chats", () => {
  it.each(SCRIPTS)("still fit a fresh shop: $id", async (script) => {
    const tokenHash = crypto.randomUUID();
    await createDemo(tokenHash, null);
    const [visitor] = await db().select({ member: people }).from(sessions).innerJoin(people, eq(people.id, sessions.personId)).where(eq(sessions.tokenHash, tokenHash));
    if (!visitor) throw new Error("No session");
    const member = { ...visitor.member, isDemo: true };
    await db().update(accounts).set({ isAiEnabled: false }).where(eq(accounts.workspaceId, member.workspaceId));

    if (script.comment) {
      await writeAsCustomer(member, script.id, null);
      await handleWebhooks(member.workspaceId);
    }
    for (const line of script.lines) {
      await writeAsCustomer(member, script.id, line);
      await handleWebhooks(member.workspaceId);
      const [chat] = await db()
        .select({ id: conversations.id })
        .from(conversations)
        .innerJoin(contacts, eq(contacts.id, conversations.contactId))
        .where(and(eq(conversations.workspaceId, member.workspaceId), eq(contacts.externalId, script.customer.externalId)));
      if (!chat) throw new Error("No chat");
      await db().update(conversations).set({ handler: "ai" }).where(eq(conversations.id, chat.id));
      await respond(member.workspaceId, chat.id, async ({ conversation, transcript }) => {
        const lines = transcript.filter(({ author }) => author === "customer").map(({ body }) => body);
        const found = findRecording(conversation.openedFromSku, lines);
        if (!found) throw new Error(`No recording for: ${line}`);
        return { driver: new ReplayDriver(found.turn, found.model, 0) };
      });
      const thread = await db().select().from(messages).where(eq(messages.conversationId, chat.id)).orderBy(messages.seq);
      expect(thread.at(-1)?.author).toBe("ai");
      const outcomes = (await db().select().from(runs).where(eq(runs.conversationId, chat.id))).map(({ outcome }) => outcome);
      expect(outcomes).not.toContain("failed");
    }
  });
});
