import type { ChatRow } from "@/server/views";

export const needsPerson = ({ handler, hasDraftOrder }: ChatRow): boolean => handler === "waiting" || hasDraftOrder;

/** Every word has to appear in the name, the product or the last message. */
export function matches({ customer, product, lastMessageText }: ChatRow, search: string): boolean {
  const text = `${customer} ${product ?? ""} ${lastMessageText}`.toLowerCase();
  return search.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}
