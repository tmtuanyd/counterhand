import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSdkMcpServer, query, tool } from "@anthropic-ai/claude-agent-sdk";
import { DriverError, EFFORT, MODEL, type AgentDriver, type DriverTask } from "../driver";

const SERVER = "shop";

/** Runs the assistant through a local Claude Code login. For recording only; the web app never imports this file. */
export class AgentSdkDriver implements AgentDriver {
  readonly mode = "live";
  readonly model = MODEL;

  async drive({ system, prompt, tools, callTool, isDone, signal }: DriverTask): Promise<void> {
    const server = createSdkMcpServer({
      name: SERVER,
      version: "1.0.0",
      tools: tools.map(({ name, description, input }) =>
        tool(name, description, input.shape, async (args) => {
          if (isDone()) return { content: [{ type: "text", text: "Your turn has ended." }] };
          const reply = await callTool(name, args);
          return { content: [{ type: "text", text: reply.ok ? JSON.stringify(reply.data) : reply.message }], isError: !reply.ok };
        }),
      ),
    });
    const abortController = new AbortController();
    signal.addEventListener("abort", () => abortController.abort(), { once: true });
    // An empty folder and no settings, skills or built-in tools: the model gets our prompt and nothing else.
    const cwd = await mkdtemp(join(tmpdir(), "counterhand-"));
    try {
      const messages = query({
        prompt,
        options: {
          model: this.model,
          effort: EFFORT,
          systemPrompt: system,
          tools: [],
          skills: [],
          settingSources: [],
          strictMcpConfig: true,
          mcpServers: { [SERVER]: server },
          allowedTools: tools.map(({ name }) => `mcp__${SERVER}__${name}`),
          persistSession: false,
          maxTurns: 12,
          abortController,
          cwd,
          env: cleanEnvironment(),
        },
      });
      for await (const message of messages) {
        if (message.type !== "result") continue;
        if (message.subtype !== "success" || message.is_error) throw new DriverError(`The run ended with an error (${message.subtype}).`);
        if (!isDone()) throw new DriverError("The model ended without an answer.");
        return;
      }
      throw new DriverError("The run ended without a result.");
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }
}

/** Drops anything a surrounding Claude Code session would pass on. */
function cleanEnvironment(): Record<string, string | undefined> {
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith("CLAUDE"));
  return {
    ...Object.fromEntries(inherited),
    CLAUDE_CODE_DISABLE_BUNDLED_SKILLS: "1",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    CLAUDE_CODE_DISABLE_WORKFLOWS: "1",
  };
}
