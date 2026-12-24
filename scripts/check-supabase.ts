/**
 * Runs the app on a real Supabase (needs Docker and `npm run build`): `npm run test:supabase`.
 * Checks what only Supabase can show: closed tables, logins, and changes announced through Realtime.
 */
import { RealtimeClient } from "@supabase/realtime-js";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { chromium, type Page } from "@playwright/test";
import { runMigrations } from "./migrate";

const run = promisify(execFile);
const APP_URL = "http://localhost:4111";
const EMAIL = "mara@example.com";
const PASSWORD = "a long enough password";

await run("npx", ["supabase", "start"], { timeout: 600_000 });
const status = JSON.parse((await run("npx", ["supabase", "status", "-o", "json"])).stdout) as Record<string, string>;
const { API_URL = "", DB_URL = "", PUBLISHABLE_KEY = "", SECRET_KEY = "" } = status;
assert(API_URL && DB_URL && PUBLISHABLE_KEY && SECRET_KEY, `Unexpected status: ${Object.keys(status).join(", ")}`);
await runMigrations(DB_URL);

const env = { ...process.env, DATABASE_URL: DB_URL, SUPABASE_URL: API_URL, SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY, SUPABASE_SECRET_KEY: SECRET_KEY, APP_URL, SECRETS_KEY: randomBytes(32).toString("base64"), SIGN_UP_CODE: "the-invitation" };
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "4111"], { env, stdio: "inherit" });
const browser = await chromium.launch();
try {
  await waitFor(async () => (await fetch(`${APP_URL}/api/health`)).ok);

  for (const table of ["messages", "contacts", "people", "sessions"]) {
    for (const method of ["GET", "POST"]) {
      const response = await fetch(`${API_URL}/rest/v1/${table}`, { method, headers: { apikey: PUBLISHABLE_KEY, "content-type": "application/json" }, body: method === "POST" ? "{}" : undefined });
      assert([401, 403].includes(response.status), `${method} ${table} answered ${response.status}`);
    }
  }
  console.log("ok  the public API key reads and writes no table");

  // Unique ids, so the check can run again on the same database.
  const accountId = String(Date.now());
  const email = EMAIL.replace("@", `+${accountId}@`);
  const { stdout } = await run("npm", ["run", "connect", "--", "--shop", "Tidewater Bikes", "--name", "Mara Lindqvist", "--email", email, "--whatsapp", accountId], { env });
  const link = stdout.match(/http\S+\/welcome\S+/)?.[0];
  assert(link, stdout);
  const page = await browser.newPage();
  await page.goto(link);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Save and open the inbox" }).click();
  await page.getByRole("button", { name: "Account: Mara" }).waitFor();
  assert.equal(await page.getByRole("region", { name: "The customer's phone" }).count(), 0);
  console.log("ok  an invitation link leads to a password and into the shop");

  await page.getByRole("button", { name: "Account: Mara" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText("The email address or the password is wrong.").waitFor();
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Account: Mara" }).waitFor();
  const again = await browser.newPage();
  await again.goto(link);
  await again.getByLabel("Password").fill(PASSWORD);
  await again.getByRole("button", { name: "Save and open the inbox" }).click();
  await again.getByText("This link was used before").waitFor();
  console.log("ok  sign out, sign in, a wrong password, and a link that works once");

  await page.getByRole("link", { name: "Connections" }).click();
  await page.getByLabel("Name").fill("Jonah Pike");
  await page.getByLabel("Email").fill(email.replace("mara", "jonah"));
  await page.getByRole("button", { name: "Add person" }).click();
  await page.getByText("Send this link to Jonah Pike").waitFor();
  console.log("ok  an admin invites an agent");

  const owner = await (await browser.newContext()).newPage();
  await owner.goto(`${APP_URL}/open?code=guessed`);
  await fillShop(owner, email.replace("mara", "lan"));
  await owner.getByText("This invitation is not valid any more").waitFor();
  await owner.goto(`${APP_URL}/open?code=the-invitation`);
  await fillShop(owner, email.replace("mara", "lan"));
  await owner.getByLabel("Password").fill(PASSWORD);
  await owner.getByRole("button", { name: "Save and open the inbox" }).click();
  await owner.getByRole("heading", { name: "Set up Nhà Gốm" }).waitFor();
  await owner.getByLabel("Try the assistant").fill("Do you deliver?");
  await owner.getByRole("button", { name: "Ask" }).click();
  await owner.getByText("No Claude key is connected").waitFor();
  assert.equal(await owner.getByRole("list", { name: "Chats" }).getByRole("link").count(), 1);
  console.log("ok  somebody with the code opens a shop of their own and tries it");

  const demo = await browser.newPage();
  const heard = new Promise<void>((resolve) => demo.on("websocket", (socket) => socket.on("framereceived", ({ payload }) => String(payload).includes("revision") && resolve())));
  await demo.goto(APP_URL);
  await demo.getByRole("button", { name: "Open the demo" }).click();
  await demo.getByRole("heading", { name: "Inbox" }).waitFor();
  await demo.waitForTimeout(2000);
  await demo.getByRole("button", { name: /stop driving to work/ }).click();
  await withTimeout(heard, "No change was announced through Realtime");
  await demo.getByRole("log", { name: "Messages on the phone" }).getByText("How tall are you").waitFor();
  console.log("ok  the browser hears about changes through Realtime");

  await assertNoListening(API_URL, PUBLISHABLE_KEY);
  console.log("ok  tables cannot be followed through Realtime");
} finally {
  await browser.close();
  const ended = new Promise((resolve) => app.once("exit", resolve));
  if (app.exitCode === null && app.kill()) await ended;
  if (!process.argv.includes("--keep")) await run("npx", ["supabase", "stop", "--no-backup"]);
}

/** Only the announcement leaves the database. Rows must not, whatever a browser subscribes to. */
async function assertNoListening(url: string, apikey: string): Promise<void> {
  const socket = new RealtimeClient(`${url.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey } });
  let rows = 0;
  socket.channel("rows").on("postgres_changes", { event: "*", schema: "public" }, () => (rows += 1)).subscribe();
  await new Promise((resolve) => setTimeout(resolve, 1500));
  // A new demo shop writes rows in most tables.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(APP_URL);
  await visitor.getByRole("button", { name: "Open the demo" }).click();
  await visitor.getByRole("heading", { name: "Inbox" }).waitFor();
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await socket.disconnect();
  assert.equal(rows, 0);
}

async function fillShop(page: Page, email: string): Promise<void> {
  await page.getByLabel("Shop").fill("Nhà Gốm");
  await page.getByLabel("Your name").fill("Lan Pham");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Time zone").fill("Asia/Ho_Chi_Minh");
  await page.getByRole("button", { name: "Continue" }).click();
}

async function waitFor(isReady: () => Promise<boolean>): Promise<void> {
  for (let second = 0; second < 40; second += 1) {
    if (await isReady().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("The app did not start.");
}

async function withTimeout(promise: Promise<void>, message: string): Promise<void> {
  await Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(message)), 15_000).unref())]);
}
