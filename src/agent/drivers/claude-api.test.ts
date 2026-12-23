import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { DriverError, type DriverTask } from "../driver";
import { TOOL_LIST } from "../tools";
import { ClaudeApiDriver } from "./claude-api";

type Answer = { stop_reason: string; content: object[] };
type Sent = { messages: { role: string; content: unknown }[]; tools: { name: string }[] };

/** Answers in order, and keeps a copy of every request as it was at that moment. */
function setup(answers: Answer[]) {
  const sent: Sent[] = [];
  const create = async (body: Sent) => {
    sent.push(structuredClone(body));
    const answer = answers.shift();
    if (!answer) throw new Error("One request too many");
    return answer;
  };
  const calls: string[] = [];
  let isDone = false;
  const task: DriverTask = {
    system: "system",
    prompt: "prompt",
    tools: TOOL_LIST,
    async callTool(name) {
      calls.push(name);
      if (name === "send_reply") isDone = true;
      return name === "shop_info" ? { ok: false, message: "No answer on this topic." } : { ok: true, data: { fine: true } };
    },
    isDone: () => isDone,
    signal: new AbortController().signal,
  };
  const client = { beta: { messages: { create } } } as unknown as Pick<Anthropic, "beta">;
  return { drive: () => new ClaudeApiDriver(client).drive(task), sent, calls };
}

const use = (name: string, id = name) => ({ type: "tool_use", id, name, input: {} });

describe("the Claude API driver", () => {
  it("returns every tool result, errors included, and stops after the reply", async () => {
    const { drive, sent, calls } = setup([
      { stop_reason: "tool_use", content: [{ type: "thinking", thinking: "", signature: "s" }, use("search_products"), use("shop_info")] },
      { stop_reason: "tool_use", content: [use("send_reply"), use("hand_over")] },
    ]);
    await drive();
    expect(calls).toEqual(["search_products", "shop_info", "send_reply"]);
    expect(sent).toHaveLength(2);
    // The first answer goes back whole: its thinking block only counts next to the calls it led to.
    expect(sent[1]?.messages[1]).toEqual({ role: "assistant", content: [{ type: "thinking", thinking: "", signature: "s" }, use("search_products"), use("shop_info")] });
    expect(sent[1]?.messages[2]?.content).toEqual([
      { type: "tool_result", tool_use_id: "search_products", content: '{"fine":true}', is_error: false },
      { type: "tool_result", tool_use_id: "shop_info", content: "No answer on this topic.", is_error: true },
    ]);
  });

  it("asks again when the model only writes text", async () => {
    const { drive, sent } = setup([
      { stop_reason: "end_turn", content: [{ type: "text", text: "Hello!" }] },
      { stop_reason: "tool_use", content: [use("send_reply")] },
    ]);
    await drive();
    expect(sent[1]?.messages.at(-1)?.content).toContain("Nothing was sent");
  });

  it("runs nothing from an answer that was cut off", async () => {
    const { drive, calls } = setup([{ stop_reason: "max_tokens", content: [use("send_reply")] }]);
    await expect(drive()).rejects.toThrow(DriverError);
    expect(calls).toEqual([]);
  });
});
