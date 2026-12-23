import type { Channel } from "@/domain/types";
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

export class SendError extends Error {}

/** For the demo: accepts everything and sends nothing. */
export const simulatedSender: Sender = {
  send: async ({ channel }) => ({ id: newExternalId(channel) }),
};

const API = "https://graph.facebook.com/v27.0";
const TIMEOUT_MS = 10_000;

/** Meta's Graph API. WhatsApp and the two page channels take different bodies for the same thing. */
export class GraphSender implements Sender {
  constructor(
    private readonly tokens: { whatsapp?: string; page?: string },
    private readonly request: typeof fetch = fetch,
  ) {}

  async send(message: OutgoingMessage): Promise<Sent> {
    const token = message.channel === "whatsapp" ? this.tokens.whatsapp : this.tokens.page;
    if (!token) throw new SendError(`No access token is set for ${message.channel}.`);
    const { path, body } = toGraphRequest(message);
    // Not retried here: after a timeout nobody knows whether the customer got the message, and twice is worse than a visible failure.
    const response = await this.request(`${API}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new SendError(error instanceof Error && error.name === "TimeoutError" ? "Meta did not answer in time. The message may have arrived." : "Meta could not be reached.");
    });
    const answer: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new SendError(readError(answer) ?? `Meta answered with status ${response.status}.`);
    const sent = readSent(answer);
    if (!sent) throw new SendError("Meta accepted the message but sent no id.");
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

function readError(answer: unknown): string | null {
  if (!answer || typeof answer !== "object") return null;
  const { error } = answer as { error?: { message?: string } };
  return error?.message ?? null;
}
