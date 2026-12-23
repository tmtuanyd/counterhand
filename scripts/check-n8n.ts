/**
 * Runs the workflows in a real n8n: `npm run test:n8n`, or `npm run test:n8n -- --local` with n8n installed instead of Docker.
 * This script plays both neighbours of n8n, the app and the team chat, and looks at what arrives.
 */
import { strict as assert } from "node:assert";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const PORT = 4110;
const NEWS_TOKEN = "check-news-token";
const API_TOKEN = "check-api-token";
const isLocal = process.argv.includes("--local");
const host = `http://${isLocal ? "127.0.0.1" : "host.docker.internal"}:${PORT}`;
const env = {
  ...process.env,
  N8N_WEBHOOK_TOKEN: NEWS_TOKEN,
  AUTOMATION_TOKEN: API_TOKEN,
  COUNTERHAND_URL: host,
  TEAM_CHAT_WEBHOOK_URL: `${host}/team-chat`,
};

const calls: { path: string; token?: string; body: string }[] = [];
let isChatDown = false;
const neighbours = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    const path = `${request.method} ${request.url}`;
    calls.push({ path, token: request.headers.authorization, body });
    response.statusCode = isChatDown && request.url === "/team-chat" ? 500 : 200;
    response.setHeader("content-type", "application/json");
    const report = { shop: "1", days: 14, chats: 74, withoutPerson: 45, won: 22, revenue: 82100, openWithPeople: 3 };
    response.end(JSON.stringify(request.url === "/api/automation/report" ? { reports: [report] } : { ok: true }));
  });
});

const news = (body: unknown, token = NEWS_TOKEN) =>
  fetch("http://127.0.0.1:4109/webhook/counterhand", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });

const n8n = isLocal ? await startLocal() : await startInDocker();
try {
  await new Promise<void>((resolve) => neighbours.listen(PORT, "0.0.0.0", resolve));
  await waitForWebhook();
  calls.length = 0;

  const order = { id: "1", type: "order_drafted", customer: "Theo", orderNumber: "T-1000", total: 5580 };
  assert.equal((await news(order)).status, 200);
  assert.deepEqual(calls.splice(0).map(({ body }) => JSON.parse(body)), [{ text: "Theo wants to buy. Please confirm order T-1000 for A$5580" }]);
  console.log("ok  news reaches the team chat");

  assert.equal((await news(order, "wrong")).status, 403);
  assert.equal(calls.length, 0);
  console.log("ok  a wrong token is refused");

  isChatDown = true;
  assert.equal((await news(order)).status, 500);
  isChatDown = false;
  calls.length = 0;
  console.log("ok  a failed delivery is reported back, so Counterhand tries again");

  assert.match(await n8n.logs(), /, 3 published workflows/);
  console.log("ok  all three workflows are switched on");

  await n8n.execute("counterhandDue01");
  assert.deepEqual(calls.splice(0), [{ path: "POST /api/automation/due", token: `Bearer ${API_TOKEN}`, body: "" }]);
  console.log("ok  the follow-up run calls Counterhand with its token");

  await n8n.execute("counterhandDaily");
  assert.deepEqual(calls.map(({ path }) => path), ["GET /api/automation/report", "POST /team-chat"]);
  assert.match(calls[1]?.body ?? "", /74 chats, 45 without a person, 22 sales worth A\$82100/);
  console.log("ok  the morning numbers reach the team chat");
} catch (error) {
  console.error(await n8n.logs());
  throw error;
} finally {
  neighbours.close();
  await n8n.stop();
}

/** The container answers before its webhooks exist, so ask for the webhook itself. */
async function waitForWebhook(): Promise<void> {
  for (let second = 0; second < 90; second += 1) {
    const status = await news({ type: "ready" }).then((response) => response.status, () => 0);
    if (status === 200) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("n8n did not start within 90 seconds.");
}

interface N8n {
  execute(workflowId: string): Promise<unknown>;
  logs(): Promise<string>;
  stop(): Promise<unknown>;
}

async function startInDocker(): Promise<N8n> {
  const compose = (...args: string[]) => run("docker", ["compose", "--project-name", "counterhand-check", ...args], { env, timeout: 60_000 });
  await run("docker", ["compose", "--project-name", "counterhand-check", "up", "-d", "--build", "n8n"], { env, timeout: 300_000 });
  return {
    // A second n8n process next to the running one. Its own port keeps the two apart.
    execute: (id) => compose("exec", "-T", "-e", "N8N_RUNNERS_BROKER_PORT=5690", "n8n", "n8n", "execute", `--id=${id}`),
    logs: async () => (await compose("logs", "--tail", "400", "n8n")).stdout,
    stop: () => compose("down", "--volumes"),
  };
}

async function startLocal(): Promise<N8n> {
  const folder = await mkdtemp(join(tmpdir(), "counterhand-n8n-"));
  const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
  const local = { ...env, N8N_USER_FOLDER: folder, N8N_PORT: "4109", N8N_RUNNERS_BROKER_PORT: "4112", N8N_BLOCK_ENV_ACCESS_IN_NODE: "false", N8N_DIAGNOSTICS_ENABLED: "false", WORKFLOWS_DIR: at("../n8n/workflows") };
  let log = "";
  const child = spawn("sh", [at("../n8n/start.sh")], { env: local });
  child.stdout.on("data", (chunk) => (log += chunk));
  child.stderr.on("data", (chunk) => (log += chunk));
  return {
    execute: (id) => run("n8n", ["execute", `--id=${id}`], { env: { ...local, N8N_RUNNERS_BROKER_PORT: "4113" }, timeout: 60_000 }),
    logs: async () => log,
    async stop() {
      const ended = new Promise((resolve) => child.once("exit", resolve));
      if (child.exitCode === null && child.kill()) await ended;
      await rm(folder, { recursive: true, force: true });
    },
  };
}
