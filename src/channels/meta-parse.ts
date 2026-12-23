import { z } from "zod";
import type { ChannelEvent, Identity } from "./events";

/**
 * Turns a webhook body from Meta into our own events. Meta adds fields and event types without
 * notice, so anything unknown is skipped instead of failing the whole delivery.
 * Formats: https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages
 */
const id = z.string().min(1);
const envelope = z.object({ object: z.string(), entry: z.array(z.unknown()) });

const whatsappEntry = z.object({
  changes: z.array(
    z.object({
      field: z.literal("messages"),
      value: z.object({
        metadata: z.object({ phone_number_id: id }),
        contacts: z.array(z.object({ profile: z.object({ name: z.string() }).optional(), wa_id: id.optional(), user_id: id.optional() })).default([]),
        messages: z.array(z.unknown()).default([]),
        statuses: z.array(z.unknown()).default([]),
      }),
    }),
  ),
});
const whatsappMessage = z.object({
  id,
  // Both can be there. People with a username may hide their number, and then only the user id is.
  from: id.optional(),
  from_user_id: id.optional(),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
});
const whatsappStatus = z.object({
  id,
  status: z.enum(["sent", "delivered", "read", "failed"]),
  errors: z.array(z.object({ title: z.string() })).optional(),
});

const pageEntry = z.object({ id, messaging: z.array(z.unknown()).default([]), changes: z.array(z.unknown()).default([]) });
const directMessage = z.object({
  sender: z.object({ id }),
  message: z.object({ mid: id, text: z.string().optional(), is_echo: z.boolean().optional() }),
});
const instagramComment = z.object({
  field: z.literal("comments"),
  value: z.object({ id, from: z.object({ id, username: z.string().optional() }), text: z.string(), media: z.object({ id }) }),
});
const pageComment = z.object({
  field: z.literal("feed"),
  value: z.object({
    item: z.literal("comment"),
    verb: z.literal("add"),
    comment_id: id,
    post_id: id,
    message: z.string(),
    from: z.object({ id, name: z.string().optional() }),
  }),
});

export function parseWebhook(body: unknown): ChannelEvent[] {
  const parsed = envelope.safeParse(body);
  if (!parsed.success) return [];
  const { object, entry } = parsed.data;
  if (object === "whatsapp_business_account") return entry.flatMap(readWhatsApp);
  if (object === "instagram") return entry.flatMap((item) => readPage(item, "instagram"));
  if (object === "page") return entry.flatMap((item) => readPage(item, "messenger"));
  return [];
}

function readWhatsApp(entry: unknown): ChannelEvent[] {
  const parsed = whatsappEntry.safeParse(entry);
  if (!parsed.success) return [];
  return parsed.data.changes.flatMap(({ value }) => {
    const source = { channel: "whatsapp", accountId: value.metadata.phone_number_id } as const;
    const messages = value.messages.flatMap((item): ChannelEvent[] => {
      const message = whatsappMessage.safeParse(item);
      if (!message.success) return [];
      const { data } = message;
      const from = data.from ?? data.from_user_id;
      // A thumbs-up on a message is not something to answer.
      if (!from || data.type === "reaction") return [];
      const contact = value.contacts.find(({ wa_id, user_id }) => (wa_id && wa_id === data.from) || (user_id && user_id === data.from_user_id));
      return [{ type: "message", ...source, externalId: data.id, from: { id: from, name: contact?.profile?.name ?? null }, text: data.text?.body ?? describeMedia(data.type) }];
    });
    const statuses = value.statuses.flatMap((item): ChannelEvent[] => {
      const status = whatsappStatus.safeParse(item);
      if (!status.success) return [];
      const { id: externalId, status: value_, errors } = status.data;
      return [{ type: "status", ...source, externalId, status: value_, error: errors?.[0]?.title }];
    });
    return [...messages, ...statuses];
  });
}

function readPage(entry: unknown, channel: "instagram" | "messenger"): ChannelEvent[] {
  const parsed = pageEntry.safeParse(entry);
  if (!parsed.success) return [];
  const { id: accountId, messaging, changes } = parsed.data;
  const messages = messaging.flatMap((item): ChannelEvent[] => {
    const direct = directMessage.safeParse(item);
    // An echo is a copy of what we sent ourselves. Answering it would make the assistant talk to itself.
    if (!direct.success || direct.data.message.is_echo) return [];
    const { sender, message } = direct.data;
    return [{ type: "message", channel, accountId, externalId: message.mid, from: { id: sender.id, name: null }, text: message.text ?? describeMedia("attachment") }];
  });
  const comments = changes.flatMap((item): ChannelEvent[] => {
    const comment = channel === "instagram" ? readInstagramComment(item) : readPageComment(item);
    // Our own public answer comes back as a comment too.
    if (!comment || comment.from.id === accountId) return [];
    return [{ type: "comment", channel, accountId, ...comment }];
  });
  return [...messages, ...comments];
}

type CommentParts = { externalId: string; from: Identity; postId: string; text: string };

function readInstagramComment(item: unknown): CommentParts | null {
  const { success, data } = instagramComment.safeParse(item);
  if (!success) return null;
  const { id: externalId, from, text, media } = data.value;
  return { externalId, from: { id: from.id, name: from.username ?? null }, postId: media.id, text };
}

function readPageComment(item: unknown): CommentParts | null {
  const { success, data } = pageComment.safeParse(item);
  if (!success) return null;
  const { comment_id, post_id, message, from } = data.value;
  return { externalId: comment_id, from: { id: from.id, name: from.name ?? null }, postId: post_id, text: message };
}

function describeMedia(type: string): string {
  return `[${type}: this app reads text only]`;
}
