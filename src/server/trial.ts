import "server-only";
import { and, eq } from "drizzle-orm";
import { newExternalId } from "@/channels/meta-write";
import { db } from "./db/client";
import { contacts, conversations } from "./db/schema";
import type { ActionResult } from "./desk";
import { AppError } from "./errors";
import type { Member } from "./session";
import { applyMessage } from "./webhooks";
import { readShop, touch } from "./workspace";

/** No customer can have this id: Meta's are digits or contain a dot. */
const TEST_CUSTOMER = { id: "test", name: "Test customer" };

/** The team writes as a customer, to see what the assistant would say. Everything is real except that nothing is sent. */
export async function writeAsTest({ workspaceId, isDemo }: Member, text: string): Promise<ActionResult> {
  if (isDemo) throw new AppError("not_allowed", "Use the phone to write as a customer.");
  return db().transaction(async (tx) => {
    const { now } = await readShop(tx, workspaceId);
    const event = { type: "message", channel: "whatsapp", accountId: "", externalId: newExternalId("whatsapp"), from: TEST_CUSTOMER, text } as const;
    // After a hand-over a real customer waits for the team. Here the next question goes to the assistant again.
    await tx
      .update(conversations)
      .set({ handler: "ai", handoverReason: null })
      .where(and(eq(conversations.workspaceId, workspaceId), eq(conversations.isTest, true), eq(conversations.handler, "waiting")));
    const next = await applyMessage(tx, workspaceId, event, now, { isTest: true });
    const [chat] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.workspaceId, workspaceId), eq(conversations.isTest, true)));
    await touch(tx, workspaceId);
    return { chatId: chat?.id, answerNext: next?.type === "respond" ? next.conversationId : undefined };
  });
}

/** Also frees the time the assistant may have booked in the test. */
export async function clearTest({ workspaceId }: Member): Promise<void> {
  await db()
    .delete(contacts)
    .where(and(eq(contacts.workspaceId, workspaceId), eq(contacts.externalId, TEST_CUSTOMER.id)));
  await touch(db(), workspaceId);
}
