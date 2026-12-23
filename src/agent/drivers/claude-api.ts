import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { DriverError, EFFORT, MODEL, type AgentDriver, type DriverTask } from "../driver";
import type { ToolSpec } from "../tools";

const MAX_REQUESTS = 10;

/**
 * The tool loop on the Messages API. Written out instead of using the SDK's runner, because
 * the turn ends when our own check accepts a reply, not when the model stops calling tools.
 */
export class ClaudeApiDriver implements AgentDriver {
  readonly mode = "live";
  readonly model = MODEL;

  constructor(private readonly client: Pick<Anthropic, "beta">) {}

  async drive({ system, prompt, tools, callTool, isDone, signal }: DriverTask): Promise<void> {
    // Append-only: the model's reasoning is only valid with the exact history before it.
    const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: prompt }];
    for (let request = 0; request < MAX_REQUESTS; request += 1) {
      const response = await this.client.beta.messages.create(
        {
          model: this.model,
          max_tokens: 8000,
          output_config: { effort: EFFORT },
          cache_control: { type: "ephemeral" },
          // If a safety classifier stops a harmless turn, another model finishes it.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system,
          tools: tools.map(toDefinition),
          messages,
        },
        { signal },
      );
      if (response.stop_reason === "end_turn") {
        messages.push({ role: "assistant", content: response.content }, { role: "user", content: "Nothing was sent. Finish with send_reply or hand_over." });
        continue;
      }
      // Any other stop can leave a call half written. Such a call must not run.
      if (response.stop_reason !== "tool_use") throw new DriverError(`The model stopped early (${response.stop_reason}).`);

      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      // One after another: a reply must not go out before the lead it depends on is saved.
      for (const block of response.content) {
        if (block.type !== "tool_use") continue;
        const reply = await callTool(block.name, block.input);
        results.push({ type: "tool_result", tool_use_id: block.id, content: reply.ok ? JSON.stringify(reply.data) : reply.message, is_error: !reply.ok });
        if (isDone()) return;
      }
      messages.push({ role: "assistant", content: response.content }, { role: "user", content: results });
    }
    throw new DriverError(`No answer after ${MAX_REQUESTS} requests.`);
  }
}

function toDefinition({ name, description, input }: ToolSpec): Anthropic.Beta.Messages.BetaTool {
  const { $schema: _, ...schema } = z.toJSONSchema(input);
  return { name, description, input_schema: { ...schema, type: "object" } };
}
