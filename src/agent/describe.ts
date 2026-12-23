import { formatMoney } from "@/domain/money";
import type { RunStep } from "./types";

export interface StepText {
  title: string;
  detail: string;
}

/** Says in plain words what the assistant did, for people who do not read JSON. */
export function describeStep({ tool, input, output, outcome }: RunStep): StepText {
  const title = TITLES[tool] ?? tool;
  if (outcome === "refused") return { title: `${title}: stopped`, detail: String(output) };
  const result = isRecord(output) ? output : {};
  switch (tool) {
    case "search_products": {
      const count = Array.isArray(result.products) ? result.products.length : 0;
      const filters = [input.use, input.riderHeightCm && `${input.riderHeightCm} cm`, typeof input.maxPrice === "number" && `up to ${formatMoney(input.maxPrice)}`].filter(Boolean);
      return { title, detail: `${filters.join(", ") || "all bikes"}: ${count} found` };
    }
    case "shop_info":
      return { title, detail: String(input.topic).replaceAll("_", " ") };
    case "free_slots":
      return { title, detail: `${Array.isArray(result.slots) ? result.slots.length : 0} free` };
    case "book_visit":
      return { title, detail: String(result.booked) };
    case "save_lead": {
      const { use, riderHeightCm, budget, timing, interestSku } = input;
      const facts = [use, riderHeightCm && `${riderHeightCm} cm`, typeof budget === "number" && formatMoney(budget), timing, interestSku];
      return { title, detail: facts.filter(Boolean).join(", ") };
    }
    case "draft_order":
      return { title, detail: `${result.orderNumber}, ${typeof result.total === "number" ? formatMoney(result.total) : ""}` };
    case "hand_over":
      return { title, detail: String(input.reason) };
    case "send_reply":
      return { title, detail: "Prices checked, message sent" };
    default:
      return { title, detail: "" };
  }
}

const TITLES: Record<string, string> = {
  search_products: "Looked up bikes",
  shop_info: "Read the shop's answer",
  free_slots: "Checked free times",
  book_visit: "Booked a time",
  save_lead: "Saved the lead",
  draft_order: "Drafted an order",
  hand_over: "Asked for a person",
  send_reply: "Answered",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
