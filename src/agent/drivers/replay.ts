import { isDeepStrictEqual } from "node:util";
import { DriverError, type AgentDriver, type DriverTask } from "../driver";
import type { RecordedTurn } from "../recordings";

export class RecordingOutdated extends DriverError {}

/**
 * Repeats the tool calls of a recorded turn. The tools run again on this shop's own data, so when a price
 * or a free slot has changed since, the recorded words would be wrong. Then nothing is sent.
 */
export class ReplayDriver implements AgentDriver {
  readonly mode = "recorded";

  constructor(
    private readonly turn: RecordedTurn,
    readonly model: string,
    private readonly paceMs = 450,
  ) {}

  async drive({ callTool, signal }: DriverTask): Promise<void> {
    for (const { tool, input, output, outcome } of this.turn.steps) {
      await pause(this.paceMs, signal);
      const reply = await callTool(tool, input);
      const matches = reply.ok === (outcome === "ok") && (!reply.ok || isDeepStrictEqual(JSON.parse(JSON.stringify(reply.data)), output));
      if (!matches) throw new RecordingOutdated(`${tool} answered differently than in the recording.`);
    }
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });
}
