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
    description: "Lists our bikes with price, range, weight, rider height and stock. Filters are optional. Use it before you name a bike or a price.",
    input: z.object({
      use: z.enum(["commuting", "family", "trails", "small spaces"]).optional(),
      riderHeightCm: z.number().int().min(100).max(230).optional(),
      maxPrice: z.number().int().positive().optional(),
    }),
  },
  shop_info: {
    name: "shop_info",
    description: "Reads the shop's own answer on one topic. Use it for any question about how the shop works.",
    input: z.object({ topic: z.enum(["opening_hours", "test_rides", "delivery", "warranty", "returns", "finance", "prices", "battery", "servicing"]) }),
  },
  free_slots: {
    name: "free_slots",
    description: "Lists free times for a test ride at the shop or a phone call, in shop time.",
    input: z.object({ kind: z.enum(["test_ride", "call"]) }),
  },
  book_visit: {
    name: "book_visit",
    description: "Books a time from free_slots after the customer has agreed to that exact time.",
    input: z.object({ kind: z.enum(["test_ride", "call"]), startsAt: z.iso.datetime(), sku: z.string().optional().describe("The bike they want to try or talk about") }),
  },
  save_lead: {
    name: "save_lead",
    description: "Saves what the customer told you, for the sales team. Only facts they stated. Call it whenever you learn one of these.",
    input: z.object({
      use: z.string().max(80).optional().describe("What the bike is for, in two to five words"),
      riderHeightCm: z.number().int().min(100).max(230).optional(),
      budget: z.number().int().positive().optional().describe("In whole dollars"),
      timing: z.string().max(80).optional().describe("When they want to own the bike, not when they visit"),
      interestSku: z.string().optional().describe("The bike they lean towards"),
    }),
  },
  draft_order: {
    name: "draft_order",
    description: "Prepares an order for a person in the shop to confirm. It is not a sale yet. Use it when the customer says they want to buy.",
    input: z.object({ sku: z.string(), quantity: z.number().int().min(1).max(5), delivery: z.enum(["pickup", "delivery"]) }),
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
