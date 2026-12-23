/**
 * Records the assistant's answers for the demo: `npm run record [script ids]`.
 * Plays the scripted customers through the real server code, with a local Claude Code login as the model.
 */
import { and, asc, eq } from "drizzle-orm";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { MODEL } from "@/agent/driver";
import { AgentSdkDriver } from "@/agent/drivers/agent-sdk";
import { recordingsSchema, type Recordings } from "@/agent/recordings";
import { SCRIPTS, type Script } from "@/agent/scripts";
import { newExternalId, toWebhook } from "@/channels/meta-write";
import { sign } from "@/channels/signature";
import { respond } from "@/server/assistant";
import { closeDatabase, db } from "@/server/db/client";
import { accounts, contacts, conversations, messages, posts, runs, sessions, workspaces } from "@/server/db/schema";
import { createDemo } from "@/server/demo";
import { SIMULATOR_SECRET } from "@/server/env";
import { acceptWebhook, handleWebhooks } from "@/server/webhooks";

const FILE = fileURLToPath(new URL("../src/recordings/chats.json", import.meta.url));
type Chat = Recordings["chats"][number];

const wanted = process.argv.slice(2);
const scripts = SCRIPTS.filter(({ id }) => wanted.length === 0 || wanted.includes(id));
const before = recordingsSchema.parse(JSON.parse(await readFile(FILE, "utf8")));

try {
  // Each customer gets a fresh shop, exactly as a visitor who starts with that customer.
  const recorded = await Promise.all(scripts.map(record));
  const chats = SCRIPTS.flatMap(({ id }) => recorded.find(({ script }) => script === id) ?? before.chats.find(({ script }) => script === id) ?? []);
  const result: Recordings = { model: MODEL, recordedOn: new Date().toISOString().slice(0, 10), chats };
  await writeFile(FILE, `${JSON.stringify(result, null, 2)}\n`);
} finally {
  await closeDatabase();
}

async function record(script: Script): Promise<Chat> {
  const tokenHash = crypto.randomUUID();
  await createDemo(tokenHash, null);
  const [session] = await db().select().from(sessions).where(eq(sessions.tokenHash, tokenHash));
  if (!session) throw new Error("The demo was not stored");
  const { workspaceId } = session;
  try {
    // While the assistant is off, webhooks are stored and nobody answers. Then this script answers with its own driver.
    await db().update(accounts).set({ isAiEnabled: false }).where(eq(accounts.workspaceId, workspaceId));
    if (script.comment) await deliver(workspaceId, script, null);
    const turns: Chat["turns"] = [];
    for (const line of script.lines) {
      await deliver(workspaceId, script, line);
      const conversationId = await openForAssistant(workspaceId, script);
      await respond(workspaceId, conversationId, async () => ({ driver: new AgentSdkDriver() }));
      const steps = await stepsOf(conversationId);
      turns.push({ customer: line, steps });
      const [answer] = (await db().select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(asc(messages.seq))).slice(-1);
      console.log(`\n[${script.id}] ${line}\n  ${steps.map(({ tool, outcome }) => (outcome === "ok" ? tool : `${tool} (refused)`)).join(" > ")}\n  ${answer?.body}`);
    }
    return { script: script.id, turns };
  } finally {
    await db().delete(workspaces).where(eq(workspaces.id, workspaceId));
  }
}

async function deliver(workspaceId: string, { channel, customer, comment }: Script, text: string | null): Promise<void> {
  const [account] = await db().select().from(accounts).where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.channel, channel)));
  const [post] = await db().select().from(posts).where(and(eq(posts.workspaceId, workspaceId), eq(posts.sku, comment?.sku ?? "")));
  const base = { channel, accountId: account?.externalId ?? "", externalId: newExternalId(channel), from: { id: customer.externalId, name: customer.name } };
  const event = text === null ? ({ ...base, type: "comment", postId: post?.externalId ?? "", text: comment?.text ?? "" } as const) : ({ ...base, type: "message", text } as const);
  const body = JSON.stringify(toWebhook(event, new Date()));
  await acceptWebhook(body, sign(body, SIMULATOR_SECRET));
  await handleWebhooks(workspaceId);
}

async function openForAssistant(workspaceId: string, { customer }: Script): Promise<string> {
  const [chat] = await db()
    .select({ id: conversations.id })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(and(eq(conversations.workspaceId, workspaceId), eq(contacts.externalId, customer.externalId)));
  if (!chat) throw new Error("The chat was not stored");
  await db().update(conversations).set({ handler: "ai", handoverReason: null }).where(eq(conversations.id, chat.id));
  return chat.id;
}

async function stepsOf(conversationId: string): Promise<Chat["turns"][number]["steps"]> {
  const attempts = await db().select().from(runs).where(eq(runs.conversationId, conversationId)).orderBy(asc(runs.createdAt));
  const last = attempts.at(-1);
  if (!last || !["replied", "handed_over"].includes(last.outcome)) throw new Error(`The assistant did not answer (${last?.outcome}).`);
  return last.steps;
}
