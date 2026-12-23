import type { Channel } from "@/domain/types";
import type { ChannelEvent } from "./events";

/** Builds the webhook body Meta would send for an event. The demo's phone uses it, and so do the tests. */
export function toWebhook(event: ChannelEvent, at: Date): unknown {
  if (event.channel === "whatsapp") return whatsapp(event, at);
  const object = event.channel === "instagram" ? "instagram" : "page";
  const entry = { id: event.accountId, time: at.getTime() };
  switch (event.type) {
    case "message":
      return {
        object,
        entry: [{ ...entry, messaging: [{ sender: { id: event.from.id }, recipient: { id: event.accountId }, timestamp: at.getTime(), message: { mid: event.externalId, text: event.text } }] }],
      };
    case "comment":
      return { object, entry: [{ ...entry, changes: [event.channel === "instagram" ? instagramComment(event) : pageComment(event, at)] }] };
    case "status":
      throw new Error("Meta reports delivery on these channels per conversation, not per message.");
  }
}

function whatsapp(event: ChannelEvent, at: Date): unknown {
  const timestamp = String(Math.floor(at.getTime() / 1000));
  const value = {
    messaging_product: "whatsapp",
    metadata: { display_phone_number: "61800000000", phone_number_id: event.accountId },
    ...(event.type === "message" && {
      contacts: [{ profile: { name: event.from.name ?? "" }, wa_id: event.from.id }],
      messages: [{ from: event.from.id, id: event.externalId, timestamp, type: "text", text: { body: event.text } }],
    }),
    ...(event.type === "status" && { statuses: [{ id: event.externalId, status: event.status, timestamp }] }),
  };
  return { object: "whatsapp_business_account", entry: [{ id: "0", changes: [{ value, field: "messages" }] }] };
}

type Comment = Extract<ChannelEvent, { type: "comment" }>;

function instagramComment({ externalId, from, text, postId }: Comment) {
  return { field: "comments", value: { id: externalId, from: { id: from.id, username: from.name }, text, media: { id: postId, media_product_type: "FEED" } } };
}

function pageComment({ externalId, from, text, postId }: Comment, at: Date) {
  return { field: "feed", value: { item: "comment", verb: "add", comment_id: externalId, post_id: postId, message: text, from, created_time: Math.floor(at.getTime() / 1000) } };
}

export function newExternalId(channel: Channel): string {
  return `${channel === "whatsapp" ? "wamid." : "m_"}${crypto.randomUUID().replaceAll("-", "")}`;
}
