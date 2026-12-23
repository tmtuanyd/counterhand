import type { ToolSpec } from "./tools";

export type ToolReply = { ok: true; data: unknown } | { ok: false; message: string };

export interface DriverTask {
  system: string;
  prompt: string;
  tools: readonly ToolSpec[];
  /** Runs one tool call. A mistake by the model comes back as `ok: false`, so it can correct itself. */
  callTool(name: string, input: unknown): Promise<ToolReply>;
  /** True once the assistant has answered or handed over. The driver stops then. */
  isDone(): boolean;
  signal: AbortSignal;
}

/**
 * Whatever decides which tool to call next: the Claude API, a local Claude Code login or a recording.
 * Tools, checks and limits stay on our side of `callTool`, so they are the same for all three.
 */
export interface AgentDriver {
  readonly mode: "live" | "recorded";
  readonly model: string;
  drive(task: DriverTask): Promise<void>;
}

export class DriverError extends Error {}

export const MODEL = "claude-opus-5-6";
/** Short chat answers with a few lookups: a customer is waiting, and the hard rules are checked in code. */
export const EFFORT = "low";
