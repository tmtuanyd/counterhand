import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { DriverError, type AgentDriver, type ToolReply } from "@/agent/driver";
import { ClaudeApiDriver } from "@/agent/drivers/claude-api";
import { RecordingOutdated, ReplayDriver } from "@/agent/drivers/replay";
import { systemPrompt, turnPrompt } from "@/agent/prompt";
import { findRecording } from "@/agent/recordings";
import { isToolName, TOOL_LIST, TOOLS } from "@/agent/tools";
import type { RunStep } from "@/agent/types";
import { checkReply, collectEvidence } from "@/domain/reply-check";
import { announce } from "./automation";
import { loadTopics } from "./catalogue";
import { db } from "./db/client";
import { activity, contacts, conversations, messages, products, runs, workspaces } from "./db/schema";
import { env } from "./env";
import { log, logError } from "./log";
import { openModelKey } from "./connections";
import { sendMessage, type Conversation } from "./send";
import { runLookup, StaleTurn, ToolRefusal, type ToolContext } from "./tools";
import { readShop, shopNow, touch } from "./workspace";

const RUN_TIMEOUT_MS = 45_000;
const LEASE_MS = 60_000;
const MAX_ROUNDS = 5;

type Picked = { driver: AgentDriver } | { driver: null; reason: string };
export type PickDriver = (chat: Chat) => Promise<Picked>;

interface Chat {
  conversation: Conversation;
  customer: string;
  openedFrom: string | null;
  transcript: { author: typeof messages.$inferSelect.author; body: string }[];
}

/**
 * Lets the assistant answer the customer's latest message. Only one run per chat writes at a time. When the
 * customer writes again meanwhile, the unfinished answer is thrown away and a new one covers both messages.
 */
export async function respond(workspaceId: string, conversationId: string, pickDriver: PickDriver = pickDefault): Promise<void> {
  if (!(await takeLease(conversationId))) return;
  let turn: number | null = null;
  try {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const chat = await loadChat(workspaceId, conversationId);
      turn = chat.conversation.turn;
      if (chat.conversation.handler !== "ai" || chat.transcript.at(-1)?.author !== "customer") break;
      if ((await runOnce(chat, pickDriver)) === "finished") break;
    }
  } finally {
    const current = await releaseLease(conversationId);
    // A message that came in after the last look found the lease taken and left it to us.
    if (turn !== null && current?.handler === "ai" && current.turn !== turn) await respond(workspaceId, conversationId, pickDriver);
  }
}

async function runOnce(chat: Chat, pickDriver: PickDriver): Promise<"finished" | "stale"> {
  const { conversation } = chat;
  const { id: conversationId, workspaceId, turn } = conversation;
  const picked = await pickDriver(chat);
  const { profile, now } = await readShop(db(), workspaceId);
  const { driver } = picked;
  // We hold the lease, so a run that still says "running" belongs to a process that died.
  await db().update(runs).set({ outcome: "failed", finishedAt: now }).where(and(eq(runs.conversationId, conversationId), eq(runs.outcome, "running")));
  const [run] = await db()
    .insert(runs)
    .values({ workspaceId, conversationId, mode: driver?.mode ?? "none", model: driver?.model, outcome: "running", createdAt: now })
    .returning({ id: runs.id });
  if (!run) throw new Error("The run was not stored");
  await touch(db(), workspaceId);

  const turnState = new Turn(chat, run.id, await earlierResults(conversationId, run.id, chat));
  const startedAt = Date.now();
  try {
    if (!driver) {
      await turnState.stepAside(picked.reason);
    } else {
      const signal = AbortSignal.timeout(RUN_TIMEOUT_MS);
      const prompt = turnPrompt({ channel: conversation.channel, now, timeZone: profile.timeZone, customer: chat.customer, facts: conversation.facts, openedFrom: chat.openedFrom, messages: chat.transcript });
      await driver.drive({ system: systemPrompt(profile, await loadTopics(workspaceId)), prompt, tools: TOOL_LIST, callTool: turnState.callTool, isDone: () => turnState.outcome !== null, signal });
      if (!turnState.outcome) throw new DriverError("The run ended without an answer.");
    }
  } catch (error) {
    if (error instanceof StaleTurn) turnState.outcome = "discarded";
    else {
      logError("run.failed", error, { workspaceId, conversationId });
      // The customer still gets an answer, and a person gets the chat.
      if (!turnState.outcome) await turnState.stepAside(explain(error), "failed");
    }
  }
  const outcome = turnState.outcome ?? "failed";
  await db().update(runs).set({ outcome, finishedAt: await shopNow(db(), workspaceId) }).where(eq(runs.id, run.id));
  await touch(db(), workspaceId);
  log("info", "run.finished", { workspaceId, conversationId, turn, mode: driver?.mode ?? "none", outcome, steps: turnState.steps.length, ms: Date.now() - startedAt });
  return outcome === "discarded" ? "stale" : "finished";
}

/** One answer in the making: the tool calls so far, and whether it has been sent. */
class Turn {
  readonly steps: RunStep[] = [];
  outcome: "replied" | "handed_over" | "discarded" | "failed" | null = null;
  private readonly context: ToolContext;

  constructor(
    private readonly chat: Chat,
    private readonly runId: string,
    private readonly earlier: readonly unknown[],
  ) {
    const { id, workspaceId, turn } = chat.conversation;
    this.context = { workspaceId, conversationId: id, turn };
  }

  callTool = async (name: string, input: unknown): Promise<ToolReply> => {
    const reply = await this.execute(name, input);
    this.steps.push({ tool: name, input: isRecord(input) ? input : {}, output: reply.ok ? reply.data : reply.message, outcome: reply.ok ? "ok" : "refused" });
    // Stored after every step, because the desk shows them as they happen.
    await db().update(runs).set({ steps: this.steps }).where(eq(runs.id, this.runId));
    await touch(db(), this.context.workspaceId);
    return reply;
  };

  private async execute(name: string, input: unknown): Promise<ToolReply> {
    if (this.outcome) return { ok: false, message: "Your turn has ended." };
    if (!isToolName(name)) return { ok: false, message: `There is no tool called ${name}.` };
    try {
      if (name === "send_reply") return await this.reply(TOOLS.send_reply.input.parse(input).text);
      if (name === "hand_over") return await this.handOver(TOOLS.hand_over.input.parse(input));
      return { ok: true, data: await runLookup(name, input, this.context) };
    } catch (error) {
      if (error instanceof ToolRefusal) return { ok: false, message: error.message };
      if (error instanceof ZodError) return { ok: false, message: `The input does not fit: ${error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).join("; ")}` };
      throw error;
    }
  }

  private check(text: string): string[] {
    const results = [...this.earlier, ...this.steps.filter(({ outcome }) => outcome === "ok").map(({ output }) => output)];
    // The lead may have been saved a moment ago, in this same turn.
    const saved = this.steps.filter(({ tool, outcome }) => tool === "save_lead" && outcome === "ok").map(({ input }) => input.budget);
    const budget = saved.findLast((value) => typeof value === "number") ?? this.chat.conversation.facts.budget;
    return checkReply(text, collectEvidence(results), budget);
  }

  private async reply(text: string): Promise<ToolReply> {
    const problems = this.check(text);
    if (problems.length > 0) return { ok: false, message: `Not sent. ${problems.join(" ")}` };
    const result = await sendMessage({ ...this.context, author: "ai", body: text });
    if (result.sent) {
      this.outcome = "replied";
      return { ok: true, data: { sent: true } };
    }
    if (result.stale) throw new StaleTurn();
    throw new DriverError(result.decision.reason);
  }

  private async handOver({ reason, message }: { reason: string; message: string }): Promise<ToolReply> {
    const problems = this.check(message);
    if (problems.length > 0) return { ok: false, message: `Not sent. ${problems.join(" ")}` };
    await this.stepAside(reason, "handed_over", { author: "ai", body: message });
    return { ok: true, data: { handedOver: true } };
  }

  /** Tells the customer and puts the chat in front of the team, in one step. */
  async stepAside(reason: string, outcome: "handed_over" | "failed" = "handed_over", message: { author: "ai" | "automation"; body: string } = { author: "automation", body: HANDOVER_MESSAGE }): Promise<void> {
    const waiting = { handler: "waiting", handoverReason: reason, isUnread: true } as const;
    const result = await sendMessage({ ...this.context, ...message, also: waiting });
    if (!result.sent && result.stale) throw new StaleTurn();
    // Writing is not allowed now, but the team still has to see the chat.
    if (!result.sent) await db().update(conversations).set({ ...waiting, nextFollowUpAt: null }).where(eq(conversations.id, this.context.conversationId));
    const { workspaceId, conversationId } = this.context;
    await db().insert(activity).values({ workspaceId, conversationId, actor: message.author === "ai" ? "Assistant" : "Automation", text: "asked for a person", createdAt: await shopNow(db(), workspaceId) });
    await announce(db(), workspaceId, conversationId, "person_needed");
    this.outcome = outcome;
  }
}

const HANDOVER_MESSAGE = "Thanks for your message. I'm getting a person from the shop, who will answer you here.";

async function loadChat(workspaceId: string, conversationId: string): Promise<Chat> {
  const [row] = await db()
    .select({ conversation: conversations, customer: contacts.name, openedFrom: products.name })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(products, and(eq(products.workspaceId, conversations.workspaceId), eq(products.sku, conversations.openedFromSku)))
    .where(and(eq(conversations.id, conversationId), eq(conversations.workspaceId, workspaceId)));
  if (!row) throw new Error("No such conversation");
  const transcript = await db().select({ author: messages.author, body: messages.body }).from(messages).where(eq(messages.conversationId, conversationId)).orderBy(asc(messages.seq));
  return { ...row, transcript };
}

/** Prices quoted earlier in this chat may be repeated. */
async function earlierResults(conversationId: string, runId: string, { transcript }: Chat): Promise<unknown[]> {
  const past = await db().select({ id: runs.id, steps: runs.steps }).from(runs).where(eq(runs.conversationId, conversationId)).orderBy(desc(runs.createdAt)).limit(20);
  const outputs = past.filter(({ id }) => id !== runId).flatMap(({ steps }) => steps.filter(({ outcome }) => outcome === "ok").map(({ output }) => output));
  return [...outputs, ...transcript.filter(({ author }) => author === "automation" || author === "person").map(({ body }) => body)];
}

async function takeLease(conversationId: string): Promise<boolean> {
  const taken = await db()
    .update(conversations)
    .set({ runLeaseUntil: new Date(Date.now() + LEASE_MS) })
    .where(and(eq(conversations.id, conversationId), eq(conversations.handler, "ai"), or(isNull(conversations.runLeaseUntil), lt(conversations.runLeaseUntil, new Date()))))
    .returning({ id: conversations.id });
  return taken.length > 0;
}

async function releaseLease(conversationId: string) {
  const [row] = await db().update(conversations).set({ runLeaseUntil: null }).where(eq(conversations.id, conversationId)).returning({ handler: conversations.handler, turn: conversations.turn });
  return row;
}

const pickDefault: PickDriver = async ({ conversation, transcript }) => {
  const { workspaceId } = conversation;
  const [shop] = await db().select({ isDemo: workspaces.isDemo, modelKey: workspaces.modelKey }).from(workspaces).where(eq(workspaces.id, workspaceId));
  // Its own key, its own bill: the limits below protect ours.
  if (shop?.modelKey) return { driver: new ClaudeApiDriver(new Anthropic({ apiKey: openModelKey(workspaceId, shop.modelKey) })) };
  if (env.ANTHROPIC_API_KEY) {
    if (await spendLiveRun(workspaceId)) return { driver: new ClaudeApiDriver(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })) };
    return { driver: null, reason: "The assistant has reached its limit for today." };
  }
  if (!shop?.isDemo) return { driver: null, reason: "No Claude key is connected. An admin can add one under Connections." };
  const lines = transcript.filter(({ author }) => author === "customer").map(({ body }) => body);
  const found = findRecording(conversation.openedFromSku, lines);
  if (found) return { driver: new ReplayDriver(found.turn, found.model) };
  return { driver: null, reason: "Free text. This demo has no model connected, only recorded answers to the suggested messages." };
};

/** Two limits, because one visitor must not use up the day for all others. */
async function spendLiveRun(workspaceId: string): Promise<boolean> {
  // A demo's runs carry its own time, so its real day comes from the workspace, which lives for two days at most.
  const yesterday = new Date(Date.now() - 24 * 3_600_000);
  const [today] = await db()
    .select({ count: sql<number>`count(*)::int` })
    .from(runs)
    .innerJoin(workspaces, eq(workspaces.id, runs.workspaceId))
    .where(and(eq(runs.mode, "live"), isNull(workspaces.modelKey), gt(sql`case when ${workspaces.isDemo} then ${workspaces.createdAt} else ${runs.createdAt} end`, yesterday)));
  if ((today?.count ?? 0) >= env.LIVE_RUNS_PER_DAY) return false;
  const spent = await db()
    .update(workspaces)
    .set({ modelRuns: sql`${workspaces.modelRuns} + 1` })
    .where(and(eq(workspaces.id, workspaceId), or(eq(workspaces.isDemo, false), lt(workspaces.modelRuns, env.LIVE_RUNS_PER_WORKSPACE))))
    .returning({ id: workspaces.id });
  return spent.length > 0;
}

function explain(error: unknown): string {
  if (error instanceof RecordingOutdated) return "The recorded answer no longer fits this shop's prices or free times.";
  if (error instanceof DriverError) return error.message;
  if (error instanceof Anthropic.RateLimitError) return "The model is busy.";
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return "Claude refused the key. An admin can replace it under Connections.";
  if (error instanceof Anthropic.BadRequestError && /credit balance/i.test(error.message)) return "The Claude account has no credit left.";
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) return "The assistant took too long.";
  return "The assistant had a technical problem.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
