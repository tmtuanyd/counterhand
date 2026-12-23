import { z } from "zod";

export interface ToolSpec {
  name: string;
  description: string;
  input: z.ZodObject;
}

/**
 * What the assistant can do. Descriptions are written for the model.
 * There is no tool for discounts, refunds or closing a sale, so no message can talk it into one.
 */
export const TOOLS = {
  search_products: {
    name: "search_products",
    description: "Lists what the shop sells, with price, details and availability, best match first. Use it before you name a product or a price.",
    input: z.object({
      query: z.string().max(120).optional().describe("Words that describe what the customer needs"),
      maxPrice: z.number().positive().optional(),
    }),
  },
  shop_info: {
    name: "shop_info",
    description: "Reads the shop's own answer on one topic. Use it for any question about how the shop works.",
    input: z.object({ topic: z.string().describe("One of the topics listed in your instructions") }),
  },
  free_slots: {
    name: "free_slots",
    description: "Lists free times for a visit to the shop or a phone call, in shop time.",
    input: z.object({ kind: z.enum(["visit", "call"]) }),
  },
  book_visit: {
    name: "book_visit",
    description: "Books a time from free_slots after the customer has agreed to that exact time.",
    input: z.object({ kind: z.enum(["visit", "call"]), startsAt: z.iso.datetime(), sku: z.string().optional().describe("The product it is about") }),
  },
  save_lead: {
    name: "save_lead",
    description: "Saves what the customer told you, for the sales team. Only facts they stated. Call it whenever you learn one of these.",
    input: z.object({
      need: z.string().max(80).optional().describe("What they need it for, in two to five words"),
      details: z.string().max(120).optional().describe("Everything known so far that decides what fits, such as sizes, amounts or people, in a few words"),
      budget: z.number().positive().optional().describe("In the shop's currency"),
      timing: z.string().max(80).optional().describe("When they want to have it, not when they visit"),
      interestSku: z.string().optional().describe("The product they lean towards"),
    }),
  },
  draft_order: {
    name: "draft_order",
    description: "Prepares an order for a person in the shop to confirm. It is not a sale yet. Use it when the customer says they want to buy.",
    input: z.object({ sku: z.string(), quantity: z.number().int().min(1).max(100), delivery: z.enum(["pickup", "delivery"]) }),
  },
  hand_over: {
    name: "hand_over",
    description:
      "Gives the chat to a person in the shop and ends your part. Use it for complaints, problems with an existing order, refunds, requests for a person, and anything you cannot answer from the tools.",
    input: z.object({
      reason: z.string().min(1).max(200).describe("One sentence for the team: what the customer needs"),
      message: z.string().min(1).describe("What to tell the customer now"),
    }),
  },
  send_reply: {
    name: "send_reply",
    description: "Sends your answer to the customer and ends your turn. Refused when it contains a price or percentage that no tool returned.",
    input: z.object({ text: z.string().min(1) }),
  },
} satisfies Record<string, ToolSpec>;

export type ToolName = keyof typeof TOOLS;
export type ToolInput<Name extends ToolName> = z.infer<(typeof TOOLS)[Name]["input"]>;

export const TOOL_LIST: readonly ToolSpec[] = Object.values(TOOLS);

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(TOOLS, name);
}
