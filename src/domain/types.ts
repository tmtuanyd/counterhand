export const CHANNELS = ["whatsapp", "instagram", "messenger"] as const;
export type Channel = (typeof CHANNELS)[number];

export const STAGES = ["new", "contacted", "qualified", "won", "lost"] as const;
export type Stage = (typeof STAGES)[number];

/** Who answers next: the assistant, a named person, or nobody yet ("waiting" for a person). */
export const HANDLERS = ["ai", "waiting", "person"] as const;
export type Handler = (typeof HANDLERS)[number];

export const ROLES = ["admin", "agent"] as const;
export type Role = (typeof ROLES)[number];

/** `automation` is a fixed rule or a follow-up: no model wrote it. */
export type Author = "customer" | "ai" | "person" | "automation";

export type MessageKind = "text" | "template" | "private_reply";

/** `queued` means written down but not confirmed as handed to Meta. */
export type DeliveryStatus = "received" | "queued" | "sent" | "delivered" | "read" | "failed";

export interface LeadFacts {
  /** What the customer needs it for. */
  need?: string;
  /** Sizes, amounts and whatever else decides what fits. */
  details?: string;
  budget?: number;
  timing?: string;
}

export interface Product {
  sku: string;
  name: string;
  summary: string;
  /** In the shop's currency. */
  price: number;
  /** Anything worth knowing, in the owner's words: "Range" and "90 km", "Seats" and "4". */
  details: ProductDetail[];
  /** Null for what never runs out, such as a service. */
  stock: number | null;
}

export interface ProductDetail {
  label: string;
  value: string;
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
