import { DAY, type Channel, type MessageKind } from "./types";

/**
 * When Meta lets a business write to a customer. The rules differ per channel and
 * per sender, and a message sent against them is rejected or puts the account at risk.
 *  - A customer's message opens a 24-hour window for free-form replies.
 *  - After it, WhatsApp accepts approved templates only.
 *  - After it, a person (not a bot) may still answer on Instagram and Messenger for 7 days,
 *    with the human agent tag.
 *  - A comment allows exactly one private message, within 7 days. The window opens when the customer answers it.
 */
export const REPLY_WINDOW = DAY;
export const HUMAN_WINDOW = 7 * DAY;
export const COMMENT_WINDOW = 7 * DAY;

export interface WindowState {
  channel: Channel;
  /** The customer's latest message. Null when the chat started from a comment they have not followed up. */
  lastInboundAt: Date | null;
}

export type SendDecision =
  | { allowed: true; tag?: "HUMAN_AGENT" }
  | { allowed: false; code: "template_only" | "window_closed" | "waiting_for_answer"; reason: string };

export function canSend(state: WindowState, by: "machine" | "person", kind: Exclude<MessageKind, "private_reply">, now: Date): SendDecision {
  const { channel, lastInboundAt } = state;
  if (kind === "template") {
    if (channel === "whatsapp") return { allowed: true };
    return { allowed: false, code: "window_closed", reason: "Message templates exist on WhatsApp only." };
  }
  if (!lastInboundAt) {
    return {
      allowed: false,
      code: "waiting_for_answer",
      reason: "A comment allows one private message. You can write again when the customer answers it.",
    };
  }
  const age = now.getTime() - lastInboundAt.getTime();
  if (age <= REPLY_WINDOW) return { allowed: true };
  if (channel === "whatsapp") {
    return {
      allowed: false,
      code: "template_only",
      reason: "The customer last wrote more than 24 hours ago. WhatsApp only accepts an approved template now.",
    };
  }
  if (by === "person" && age <= HUMAN_WINDOW) return { allowed: true, tag: "HUMAN_AGENT" };
  return {
    allowed: false,
    code: "window_closed",
    reason:
      by === "person"
        ? "The customer last wrote more than 7 days ago. They have to write first."
        : "The customer last wrote more than 24 hours ago. Automatic messages are not allowed now.",
  };
}

export function canReplyPrivately(comment: { createdAt: Date; alreadyReplied: boolean }, now: Date): boolean {
  return !comment.alreadyReplied && now.getTime() - comment.createdAt.getTime() <= COMMENT_WINDOW;
}

export function windowClosesAt(lastInboundAt: Date): Date {
  return new Date(lastInboundAt.getTime() + REPLY_WINDOW);
}
