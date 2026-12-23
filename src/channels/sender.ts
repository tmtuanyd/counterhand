import type { Channel } from "@/domain/types";
import { callGraph, GraphError, type MetaCredentials } from "./graph";
import { newExternalId } from "./meta-write";

export type OutgoingMessage = { channel: Channel; accountId: string } & (
  | { kind: "text"; to: string; text: string; tag?: "HUMAN_AGENT" }
  | { kind: "template"; to: string; template: string; parameters: string[] }
  | { kind: "private_reply"; commentId: string; text: string }
  | { kind: "public_reply"; commentId: string; text: string }
);

export interface Sender {
  send(message: OutgoingMessage): Promise<Sent>;
}

export interface Sent {
  /** Meta's id for the message. */
  id: string;
  /** After a private reply on Facebook: the id this person has in Messenger, which differs from the comment's author id. */
  recipientId?: string;
}

/** For the demo: accepts everything and sends nothing. */
export const simulatedSender: Sender = {
  send: async ({ channel }) => ({ id: newExternalId(channel) }),
};

/** WhatsApp and the two page channels take different bodies for the same thing. */
export class GraphSender implements Sender {
  constructor(
    private readonly credentials: MetaCredentials,
    private readonly request?: typeof fetch,
  ) {}

  async send(message: OutgoingMessage): Promise<Sent> {
    const { path, body } = toGraphRequest(message);
    const answer = await callGraph(path, this.credentials, body, this.request).catch((error: unknown) => {
      // Not repeated: the same message twice is worse than a failure the team can see.
      if (error instanceof GraphError && error.isTimeout) throw new GraphError(`${error.message} The message may have arrived.`, true);
      throw error;
    });
    const sent = readSent(answer);
    if (!sent) throw new GraphError("Meta accepted the message but sent no id.");
    return sent;
  }
}

/** On the page channels the access token decides which page or Instagram account "me" is. */
export function toGraphRequest(message: OutgoingMessage): { path: string; body: unknown } {
  const { channel, accountId } = message;
  switch (message.kind) {
    case "public_reply":
      return { path: `${message.commentId}/${channel === "instagram" ? "replies" : "comments"}`, body: { message: message.text } };
    case "private_reply":
      return { path: "me/messages", body: { recipient: { comment_id: message.commentId }, message: { text: message.text } } };
    case "template":
      return {
        path: `${accountId}/messages`,
        body: {
          messaging_product: "whatsapp",
          ...whatsappRecipient(message.to),
          type: "template",
          template: { name: message.template, language: { code: "en" }, components: [{ type: "body", parameters: message.parameters.map((text) => ({ type: "text", text })) }] },
        },
      };
    case "text":
      if (channel === "whatsapp") {
        return { path: `${accountId}/messages`, body: { messaging_product: "whatsapp", recipient_type: "individual", ...whatsappRecipient(message.to), type: "text", text: { body: message.text } } };
      }
      return {
        path: "me/messages",
        body: { recipient: { id: message.to }, message: { text: message.text }, ...(message.tag ? { messaging_type: "MESSAGE_TAG", tag: message.tag } : { messaging_type: "RESPONSE" }) },
      };
  }
}

function readSent(answer: unknown): Sent | null {
  if (!answer || typeof answer !== "object") return null;
  const { messages, message_id, id, recipient_id } = answer as { messages?: { id?: string }[]; message_id?: string; id?: string; recipient_id?: string };
  const sentId = messages?.[0]?.id ?? message_id ?? id;
  return sentId ? { id: sentId, recipientId: recipient_id } : null;
}

/** People who hide their WhatsApp number are addressed by user id, in another field. */
function whatsappRecipient(to: string) {
  return /^\d+$/.test(to) ? { to } : { recipient: to };
}
