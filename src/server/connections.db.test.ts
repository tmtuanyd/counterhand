import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelEvent } from "@/channels/events";
import { toWebhook } from "@/channels/meta-write";
import { sign } from "@/channels/signature";
import { newShopProfile } from "@/domain/shop";
import { respond } from "./assistant";
import { changeConnection } from "./connections";
import { chooseAccount, finishLogin, readTicket, startLogin } from "./login";
import { closeDatabase, db } from "./db/client";
import { accounts, automationEvents, bookings, conversations, messages, people, workspaces } from "./db/schema";
import { createDemo, insertShop } from "./demo";
import { act } from "./desk";
import type { Member } from "./session";
import { loadStats } from "./stats";
import { seal, unseal, verifyTokenFor } from "./vault";
import { loadDesk, loadShop } from "./views";
import { acceptShopWebhook, acceptWebhook, handleWebhooks } from "./webhooks";

const WHATSAPP = { type: "connect_whatsapp", phoneNumberId: "555000111", businessId: "555000222", token: "whatsapp-token", appSecret: "the-app-secret" } as const;
const PAGE = { type: "connect_page", token: "the-page-token", appSecret: "the-app-secret" } as const;

let owner: Member;
let calls: { url: URL; body: unknown; token: string | null }[];

/** Stands in for Meta and Anthropic. It has never been checked against the real ones. */
function answerWith(answers: Record<string, { status?: number; body: unknown }>): void {
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null, token: new Headers(init?.headers).get("authorization") });
    const found = Object.entries(answers).find(([path]) => url.pathname.endsWith(path));
    return Response.json(found?.[1].body ?? { success: true }, { status: found?.[1].status ?? 200 });
  });
}

const META = {
  "/555000111": { body: { id: "555000111", display_phone_number: "+84 90 000 0000", verified_name: "Nhà Gốm" } },
  "/me": { body: { id: "700", name: "Nhà Gốm", instagram_business_account: { id: "800", username: "nhagom" } } },
  "/messages": { body: { messages: [{ id: "wamid.out" }], message_id: "m.out" } },
};

beforeEach(async () => {
  calls = [];
  owner = await openRealShop();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await db().delete(workspaces);
});
afterAll(closeDatabase);

describe("sealed values", () => {
  it("open for their owner only, and never look the same twice", () => {
    const sealed = seal("secret ü", "shop-1");
    expect(unseal(sealed, "shop-1")).toBe("secret ü");
    expect(seal("secret ü", "shop-1")).not.toBe(sealed);
    expect(() => unseal(sealed, "shop-2")).toThrow();
    expect(() => unseal(`${sealed.slice(0, -4)}AAAA`, "shop-1")).toThrow();
  });
});

describe("a shop's own Meta app", () => {
  it("connects a number after Meta has shown that the token opens it", async () => {
    answerWith(META);
    await changeConnection(owner, WHATSAPP);
    const [account] = await db().select().from(accounts).where(eq(accounts.workspaceId, owner.workspaceId));
    expect(account).toMatchObject({ channel: "whatsapp", externalId: "555000111", name: "Nhà Gốm, +84 90 000 0000", transport: "meta" });
    expect(account?.credentials).not.toContain("token");
    expect(calls.map(({ url }) => url.pathname)).toEqual(["/v27.0/555000111", "/v27.0/555000222/subscribed_apps"]);
    expect(calls.every(({ url, token }) => token === "Bearer whatsapp-token" && url.searchParams.get("appsecret_proof")?.length === 64)).toBe(true);
  });

  it("opens Messenger and the linked Instagram account with one token", async () => {
    answerWith(META);
    await changeConnection(owner, PAGE);
    expect((await loadShop(owner)).accounts.map(({ channel, name }) => `${channel} ${name}`)).toEqual(["instagram @nhagom", "messenger Nhà Gốm"]);
  });

  it("passes on what Meta says, and stores nothing", async () => {
    answerWith({ "/555000111": { status: 401, body: { error: { message: "Session has expired" } } } });
    await expect(changeConnection(owner, WHATSAPP)).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("Session has expired") });
    expect(await db().select().from(accounts)).toEqual([]);
  });

  it("leaves a number with the shop that has it", async () => {
    answerWith(META);
    await changeConnection(owner, WHATSAPP);
    await expect(changeConnection(await openRealShop(), WHATSAPP)).rejects.toMatchObject({ code: "conflict" });
  });

  it("takes messages signed with its own secret, at its own address, and answers with its own token", async () => {
    answerWith(META);
    await changeConnection(owner, WHATSAPP);
    await db().update(accounts).set({ isAiEnabled: false });
    const body = bodyOf("Xin chào");
    expect((await acceptShopWebhook(owner.workspaceId, body, sign(body, "another-secret"))).accepted).toBe(false);
    expect((await acceptWebhook(body, sign(body, "the-app-secret"))).accepted).toBe(false);
    const other = await openRealShop();
    expect((await acceptShopWebhook(other.workspaceId, body, sign(body, "the-app-secret"))).accepted).toBe(false);

    expect((await acceptShopWebhook(owner.workspaceId, body, sign(body, "the-app-secret"))).workspaceIds).toEqual([owner.workspaceId]);
    await handleWebhooks(owner.workspaceId);
    const [chat] = await db().select().from(conversations);
    if (!chat) throw new Error("No chat");
    calls = [];
    await act(owner, { type: "reply", conversationId: chat.id, text: "Chào bạn" });
    expect(calls).toMatchObject([{ token: "Bearer whatsapp-token", body: { to: "84900000001", text: { body: "Chào bạn" } } }]);
  });

  it("cannot write into another shop's account, even with a valid signature of its own", async () => {
    answerWith(META);
    await changeConnection(owner, WHATSAPP);
    const attacker = await openRealShop();
    answerWith({ "/me": { body: { id: "701", name: "Other" } } });
    await changeConnection(attacker, { ...PAGE, appSecret: "attackers-secret" });
    const body = bodyOf("Forged");
    expect((await acceptShopWebhook(attacker.workspaceId, body, sign(body, "attackers-secret"))).workspaceIds).toEqual([]);
  });

  it("keeps the chats after disconnecting, and says why nobody can write", async () => {
    answerWith(META);
    await changeConnection(owner, WHATSAPP);
    const body = bodyOf("Hi");
    await db().update(accounts).set({ isAiEnabled: false });
    await acceptShopWebhook(owner.workspaceId, body, sign(body, "the-app-secret"));
    await handleWebhooks(owner.workspaceId);
    await changeConnection(owner, { type: "disconnect", channel: "whatsapp" });
    const [chat] = await db().select().from(conversations);
    await expect(act(owner, { type: "reply", conversationId: chat?.id ?? "", text: "Hello" })).rejects.toMatchObject({ code: "window_closed", message: expect.stringContaining("not connected") });
  });

  it("shows the verify token to admins only, and a different one per shop", async () => {
    expect((await loadShop(owner)).connections.webhook).toEqual({ path: `/api/webhooks/meta/${owner.workspaceId}`, verifyToken: verifyTokenFor(owner.workspaceId) });
    expect((await loadShop({ ...owner, role: "agent" })).connections.webhook).toBeNull();
    expect(verifyTokenFor(owner.workspaceId)).not.toBe(verifyTokenFor(crypto.randomUUID()));
    await expect(act({ ...owner, role: "agent" }, WHATSAPP)).rejects.toMatchObject({ code: "not_allowed" });
    await expect(changeConnection({ ...owner, isDemo: true }, WHATSAPP)).rejects.toMatchObject({ code: "not_allowed" });
  });
});

describe("signing in with Facebook", () => {
  const ORIGIN = "https://desk.example.com";
  const debug = (scope: string, ids: string[], more = {}) => ({ body: { data: { app_id: "9001", is_valid: true, expires_at: 0, scopes: ["whatsapp_business_management", "whatsapp_business_messaging", "pages_show_list", "pages_manage_metadata", "pages_messaging"], granular_scopes: [{ scope, target_ids: ids }], ...more } } });
  const LOGIN = {
    ...META,
    "/oauth/access_token": { body: { access_token: "token-of-the-shop" } },
    "/debug_token": debug("whatsapp_business_management", ["555000222"]),
    "/555000222/phone_numbers": { body: { data: [{ id: "555000111", display_phone_number: "+84 90 000 0000", verified_name: "Nhà Gốm" }] } },
  };
  const signIn = async (kind: "whatsapp" | "page", member = owner) => {
    const { url, ticket } = startLogin(member, kind, ORIGIN);
    return finishLogin(member, ticket, { code: "the-code", state: new URL(url).searchParams.get("state") }, ORIGIN);
  };

  it("asks for what Meta's own example asks for", () => {
    const query = new URL(startLogin(owner, "whatsapp", ORIGIN).url).searchParams;
    expect(Object.fromEntries(query)).toMatchObject({ client_id: "9001", config_id: "9002", redirect_uri: `${ORIGIN}/api/connect/done`, response_type: "code", override_default_response_type: "true" });
    expect(new URL(startLogin(owner, "page", ORIGIN).url).searchParams.get("config_id")).toBe("9003");
  });

  it("connects the one number that was shared, and switches a new one on", async () => {
    answerWith(LOGIN);
    expect(await signIn("whatsapp")).toBeNull();
    expect((await loadShop(owner)).accounts).toMatchObject([{ channel: "whatsapp", name: "Nhà Gốm, +84 90 000 0000", isSharedApp: true }]);
    expect(calls.find(({ url }) => url.pathname.endsWith("/555000111/register"))?.body).toEqual({ messaging_product: "whatsapp", pin: expect.stringMatching(/^\d{6}$/) });
    expect(calls.some(({ url }) => url.pathname.endsWith("/555000222/subscribed_apps"))).toBe(true);
  });

  it("does not register a number that works already", async () => {
    answerWith({ ...LOGIN, "/555000111": { body: { id: "555000111", display_phone_number: "+84 90 000 0000", status: "CONNECTED" } } });
    await signIn("whatsapp");
    expect(calls.some(({ url }) => url.pathname.endsWith("/register"))).toBe(false);
  });

  it("takes its messages at the common address only, and answers with the shop's token", async () => {
    answerWith(LOGIN);
    await signIn("whatsapp");
    await db().update(accounts).set({ isAiEnabled: false });
    const body = bodyOf("Xin chào");
    expect((await acceptShopWebhook(owner.workspaceId, body, sign(body, "our-app-secret"))).accepted).toBe(false);
    expect((await acceptWebhook(body, sign(body, "our-app-secret"))).workspaceIds).toEqual([owner.workspaceId]);
    await handleWebhooks(owner.workspaceId);
    const [chat] = await db().select().from(conversations);
    calls = [];
    await act(owner, { type: "reply", conversationId: chat?.id ?? "", text: "Chào bạn" });
    expect(calls).toMatchObject([{ token: "Bearer token-of-the-shop", body: { text: { body: "Chào bạn" } } }]);
    expect(calls[0]?.url.searchParams.get("appsecret_proof")).toHaveLength(64);
  });

  it("lets the owner choose between pages, and only among those shared", async () => {
    answerWith({ ...LOGIN, "/debug_token": debug("pages_messaging", ["700", "701"], { expires_at: 1 }), "/700": { body: { id: "700", name: "Nhà Gốm", access_token: "page-token" } }, "/701": { body: { id: "701", name: "Other", access_token: "x" } } });
    const ticket = await signIn("page");
    expect(calls.some(({ url }) => url.searchParams.get("grant_type") === "fb_exchange_token")).toBe(true);
    expect(readTicket(owner, ticket ?? "")).toMatchObject({ type: "choosing", kind: "page" });
    expect(await db().select().from(accounts)).toEqual([]);
    await expect(chooseAccount(owner, ticket ?? "", "702")).rejects.toMatchObject({ code: "not_found" });
    await chooseAccount(owner, ticket ?? "", "700");
    expect((await loadShop(owner)).accounts.map(({ channel, name }) => `${channel} ${name}`)).toEqual(["instagram @nhagom", "messenger Nhà Gốm"]);
  });

  it("refuses a sign-in that this person did not start", async () => {
    answerWith(LOGIN);
    const { url, ticket } = startLogin(owner, "whatsapp", ORIGIN);
    const state = new URL(url).searchParams.get("state");
    const reasonOf = async (member: Member, code: string | null, given: string | null) => readTicket(member, (await finishLogin(member, ticket, { code, state: given }, ORIGIN)) ?? "");
    expect(await reasonOf(owner, "the-code", "another-state")).toMatchObject({ type: "failed", reason: expect.stringContaining("does not belong") });
    expect(await reasonOf(owner, null, state)).toMatchObject({ type: "failed", reason: expect.stringContaining("closed") });
    expect(await reasonOf(await openRealShop(), "the-code", state)).toMatchObject({ type: "failed" });
    expect(calls).toEqual([]);
    expect(() => startLogin({ ...owner, role: "agent" }, "whatsapp", ORIGIN)).toThrow("Only an admin");
    expect(() => startLogin({ ...owner, isDemo: true }, "whatsapp", ORIGIN)).toThrow("Only an admin");
  });

  it("names the permissions that are missing, and tells them from a missing page", async () => {
    answerWith({ ...LOGIN, "/debug_token": debug("pages_messaging", [], { scopes: ["pages_show_list"] }) });
    expect(readTicket(owner, (await signIn("page")) ?? "")).toMatchObject({ type: "failed", reason: expect.stringContaining("pages_manage_metadata, pages_messaging") });
    answerWith({ ...LOGIN, "/debug_token": debug("pages_messaging", []), "/me/accounts": { body: { data: [] } } });
    expect(readTicket(owner, (await signIn("page")) ?? "")).toMatchObject({ type: "failed", reason: expect.stringContaining("no page came with them") });
  });

  it("refuses a token made for another app, and says when nothing was shared", async () => {
    answerWith({ ...LOGIN, "/debug_token": debug("whatsapp_business_management", ["555000222"], { app_id: "1" }) });
    expect(readTicket(owner, (await signIn("whatsapp")) ?? "")).toMatchObject({ type: "failed", reason: expect.stringContaining("another app") });
    answerWith({ ...LOGIN, "/debug_token": debug("whatsapp_business_management", []) });
    expect(readTicket(owner, (await signIn("whatsapp")) ?? "")).toMatchObject({ type: "failed", reason: expect.stringContaining("No WhatsApp number") });
    expect(await db().select().from(accounts)).toEqual([]);
  });
});

describe("a shop's own Claude key", () => {
  it("is checked, stored sealed, used for its answers, and can be removed", async () => {
    answerWith({ "/models/claude-opus-5-6": { body: { id: "claude-opus-5-6", type: "model" } }, "/messages": { status: 401, body: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } } });
    await act(owner, { type: "save_model_key", key: "sk-test-of-the-shop" });
    const [shop] = await db().select({ modelKey: workspaces.modelKey }).from(workspaces).where(eq(workspaces.id, owner.workspaceId));
    expect(shop?.modelKey).not.toContain("sk-test");
    expect((await loadShop(owner)).connections.model).toBe("own");

    const { chatId } = await act(owner, { type: "write_as_test", text: "Hello?" });
    await respond(owner.workspaceId, chatId ?? "");
    expect((await loadDesk(owner, { chatId })).open?.handoverReason).toContain("Claude refused the key");

    // The next question goes to the assistant again, without anybody giving the chat back.
    expect((await act(owner, { type: "write_as_test", text: "And now?" })).answerNext).toBe(chatId);

    await act(owner, { type: "remove_model_key" });
    expect((await loadShop(owner)).connections.model).toBe("none");
  });

  it("is not stored when Anthropic does not know it", async () => {
    answerWith({ "/models/claude-opus-5-6": { status: 401, body: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } } });
    await expect(act(owner, { type: "save_model_key", key: "sk-test-wrong-key" })).rejects.toMatchObject({ code: "invalid" });
    expect((await loadShop(owner)).connections.model).toBe("none");
  });
});

describe("the test chat", () => {
  it("runs the real assistant, sends nothing, and counts nowhere", async () => {
    answerWith({});
    await act(owner, { type: "save_product", name: "Bowl", summary: "", price: 20, details: [], stock: 1 });
    const { chatId = "", answerNext } = await act(owner, { type: "write_as_test", text: "One bowl please" });
    expect(answerNext).toBe(chatId);
    await respond(owner.workspaceId, chatId, async () => ({
      driver: {
        mode: "live",
        model: "stub",
        async drive({ callTool }) {
          const slots = await callTool("free_slots", { kind: "call" });
          const startsAt = slots.ok ? (slots.data as { slots: { startsAt: string }[] }).slots[0]?.startsAt : "";
          await callTool("book_visit", { kind: "call", startsAt });
          await callTool("draft_order", { sku: "BOWL", quantity: 1, delivery: "pickup" });
          await callTool("send_reply", { text: "Done, that is $20." });
        },
      },
    }));
    const thread = await db().select().from(messages).where(eq(messages.conversationId, chatId)).orderBy(messages.seq);
    expect(thread.map(({ author, status }) => `${author} ${status}`)).toEqual(["customer received", "ai read"]);
    expect(calls).toEqual([]);
    expect(await db().select().from(automationEvents)).toEqual([]);
    expect(await loadStats(owner.workspaceId)).toMatchObject({ chats: 0, assistantAnswer: null });
    expect((await loadDesk(owner, { chatId })).open).toMatchObject({ isTest: true, nextFollowUpAt: null, order: { number: "1001" } });
    await expect(act(owner, { type: "confirm_order", conversationId: chatId })).rejects.toMatchObject({ code: "conflict" });

    await act(owner, { type: "clear_test" });
    expect(await db().select().from(bookings)).toEqual([]);
    expect((await loadDesk(owner, {})).chats).toEqual([]);
  });

  it("does not exist in the demo", async () => {
    const tokenHash = crypto.randomUUID();
    await createDemo(tokenHash, null);
    await expect(act({ ...owner, isDemo: true }, { type: "write_as_test", text: "Hi" })).rejects.toMatchObject({ code: "not_allowed" });
  });
});

describe("an imported catalogue", () => {
  const product = (name: string, price: number) => ({ name, summary: "", price, details: [], stock: null });

  it("adds what is new and replaces what has the same name", async () => {
    await act(owner, { type: "import_products", products: [product("Bowl", 10), product("Cup", 5)] });
    await act(owner, { type: "import_products", products: [product("bowl", 12), product("Plate", 8), product("Plate!", 9)] });
    expect((await loadShop(owner)).products.map(({ sku, price }) => `${sku} ${price}`)).toEqual(["CUP 5", "PLATE 8", "PLATE-2 9", "BOWL 12"]);
  });

  it("is stored whole or not at all", async () => {
    await act(owner, { type: "import_products", products: Array.from({ length: 400 }, (_, index) => product(`A${index}`, 1)) });
    await expect(act(owner, { type: "import_products", products: [product("A1", 2), ...Array.from({ length: 101 }, (_, index) => product(`B${index}`, 1))] })).rejects.toMatchObject({ code: "conflict" });
    const { products } = await loadShop(owner);
    expect(products).toHaveLength(400);
    expect(products.every(({ price }) => price === 1)).toBe(true);
  });
});

function bodyOf(text: string): string {
  const event: ChannelEvent = { type: "message", channel: "whatsapp", accountId: "555000111", externalId: `wamid.${crypto.randomUUID()}`, from: { id: "84900000001", name: "Lan" }, text };
  return JSON.stringify(toWebhook(event, new Date()));
}

async function openRealShop(): Promise<Member> {
  return db().transaction(async (tx) => {
    const workspaceId = await insertShop(tx, { isDemo: false, profile: newShopProfile("Nhà Gốm", "USD", "Asia/Ho_Chi_Minh") });
    const [person] = await tx.insert(people).values({ workspaceId, name: "Lan", role: "admin" }).returning();
    if (!person) throw new Error("No owner");
    return { id: person.id, name: person.name, role: person.role, workspaceId, isDemo: false };
  });
}
