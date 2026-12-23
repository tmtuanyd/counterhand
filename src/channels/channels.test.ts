import { describe, expect, it, vi } from "vitest";
import type { ChannelEvent } from "./events";
import { parseWebhook } from "./meta-parse";
import { toWebhook } from "./meta-write";
import { GraphSender, toGraphRequest } from "./sender";
import { isSignedByMeta, sign } from "./signature";

const NOW = new Date("2027-02-02T04:00:00Z");
const from = { id: "61400000001", name: "Imogen" };

/** Bodies as Meta's reference shows them, with example values. */
const whatsapp = (value: object) => ({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "1", phone_number_id: "pn" }, ...value } }] }] });

describe("webhooks from Meta", () => {
  it.each<ChannelEvent>([
    { type: "message", channel: "whatsapp", accountId: "pn", externalId: "wamid.1", from, text: "Hi" },
    { type: "status", channel: "whatsapp", accountId: "pn", externalId: "wamid.1", status: "read", error: undefined },
    { type: "message", channel: "instagram", accountId: "ig", externalId: "m1", from: { id: "9", name: null }, text: "Hi" },
    { type: "message", channel: "messenger", accountId: "pg", externalId: "m1", from: { id: "9", name: null }, text: "Hi" },
    { type: "comment", channel: "instagram", accountId: "ig", externalId: "c1", from, postId: "p1", text: "price?" },
    { type: "comment", channel: "messenger", accountId: "pg", externalId: "c1", from, postId: "p1", text: "price?" },
  ])("reads what the simulator writes: $type on $channel", (event) => {
    expect(parseWebhook(toWebhook(event, NOW))).toEqual([event]);
  });

  it("knows a WhatsApp customer who hides their number by user id", () => {
    const body = whatsapp({
      contacts: [{ profile: { name: "Sam" }, user_id: "AU.123" }],
      messages: [{ from_user_id: "AU.123", id: "wamid.2", timestamp: "1", type: "text", text: { body: "Hello" } }],
    });
    expect(parseWebhook(body)).toMatchObject([{ from: { id: "AU.123", name: "Sam" }, text: "Hello" }]);
  });

  it("keeps a photo as a message instead of dropping it", () => {
    const body = whatsapp({ messages: [{ from: "1", id: "wamid.3", timestamp: "1", type: "image", image: { id: "x" } }] });
    expect(parseWebhook(body)).toMatchObject([{ type: "message", text: "[image: this app reads text only]" }]);
  });

  it("leaves a reaction without an answer", () => {
    expect(parseWebhook(whatsapp({ messages: [{ from: "1", id: "wamid.4", timestamp: "1", type: "reaction", reaction: { message_id: "wamid.1", emoji: "👍" } }] }))).toEqual([]);
  });

  it("ignores echoes of our own messages and our own comments", () => {
    const echo = { object: "page", entry: [{ id: "pg", messaging: [{ sender: { id: "pg" }, message: { mid: "m", text: "Hi", is_echo: true } }] }] };
    const own = toWebhook({ type: "comment", channel: "instagram", accountId: "ig", externalId: "c", from: { id: "ig", name: "us" }, postId: "p", text: "sent" }, NOW);
    expect(parseWebhook(echo)).toEqual([]);
    expect(parseWebhook(own)).toEqual([]);
  });

  it("skips what it does not know without losing the rest", () => {
    const body = whatsapp({ messages: [{ nonsense: true }, { from: "1", id: "wamid.4", type: "text", text: { body: "still here" } }] });
    expect(parseWebhook(body)).toMatchObject([{ text: "still here" }]);
    expect(parseWebhook({ object: "something_new", entry: [{}] })).toEqual([]);
    expect(parseWebhook("not an object")).toEqual([]);
  });
});

describe("signatures", () => {
  const body = '{"text":"\\u00e4\\u00f6"}';

  it("accepts the exact body with the right secret only", () => {
    const header = sign(body, "secret");
    expect(isSignedByMeta(body, header, "secret")).toBe(true);
    expect(isSignedByMeta(body, header, "other")).toBe(false);
    // The same JSON after parsing and writing it again is a different body.
    expect(isSignedByMeta(JSON.stringify(JSON.parse(body)), header, "secret")).toBe(false);
  });

  it.each([null, "", "sha256=", "sha256=abc", "sha1=abc"])("refuses the header %j", (header) => {
    expect(isSignedByMeta(body, header, "secret")).toBe(false);
  });
});

describe("sending", () => {
  it("tags a person's late answer, and answers a comment by its id", () => {
    expect(toGraphRequest({ kind: "text", channel: "messenger", accountId: "pg", to: "9", text: "Hi", tag: "HUMAN_AGENT" }).body).toMatchObject({ messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" });
    expect(toGraphRequest({ kind: "private_reply", channel: "instagram", accountId: "ig", commentId: "c1", text: "Hi" }).body).toEqual({ recipient: { comment_id: "c1" }, message: { text: "Hi" } });
  });

  it("addresses a WhatsApp customer without a number by user id", () => {
    expect(toGraphRequest({ kind: "text", channel: "whatsapp", accountId: "pn", to: "AU.123", text: "Hi" }).body).toMatchObject({ recipient: "AU.123" });
  });

  it("returns Meta's id, and turns its errors into ours", async () => {
    const answer = (status: number, body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body, { status }));
    const text = { kind: "text", channel: "whatsapp", accountId: "pn", to: "1", text: "Hi" } as const;
    const good = answer(200, { messages: [{ id: "wamid.9" }] });
    await expect(new GraphSender({ token: "t" }, good).send(text)).resolves.toEqual({ id: "wamid.9", recipientId: undefined });
    expect(good.mock.calls[0]?.[0]).toBe("https://graph.facebook.com/v27.0/pn/messages");
    await expect(new GraphSender({ token: "t" }, answer(400, { error: { message: "Re-engagement message" } })).send(text)).rejects.toThrow("Re-engagement message");
    await expect(new GraphSender({ token: "t" }, vi.fn<typeof fetch>(async () => Promise.reject(new DOMException("", "TimeoutError")))).send(text)).rejects.toThrow("may have arrived");
  });
});
