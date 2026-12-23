import type { Channel } from "@/domain/types";

/** What the rest of the app sees. Nothing outside `channels/` knows Meta's formats. */
export type ChannelEvent =
  | { type: "message"; channel: Channel; accountId: string; externalId: string; from: Identity; text: string }
  | { type: "status"; channel: Channel; accountId: string; externalId: string; status: "sent" | "delivered" | "read" | "failed"; error?: string }
  | { type: "comment"; channel: Channel; accountId: string; externalId: string; from: Identity; postId: string; text: string };

export interface Identity {
  id: string;
  name: string | null;
}

export function summarise(event: ChannelEvent): string {
  switch (event.type) {
    case "message":
      return `Message from ${event.from.name ?? "a customer"}`;
    case "comment":
      return `Comment by ${event.from.name ?? "a customer"}`;
    case "status":
      return `Message ${event.status}`;
  }
}
