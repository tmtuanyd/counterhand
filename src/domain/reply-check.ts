import { roundMoney } from "./money";

/**
 * The last check before a message written by a model leaves the shop. A wrong price or an
 * invented discount is a promise to a customer, so those may only come from what our own tools returned.
 */
export const MAX_REPLY_LENGTH = 700;

const NUMBER = String.raw`\d+(?:[.,'\u00a0\u202f]\d{3})*(?:[.,]\d{1,2})?(?!\d)`;
/** "3k", "2 triệu": how people shorten large amounts. */
const SCALES: Record<string, number> = { k: 1e3, thousand: 1e3, nghìn: 1e3, ngàn: 1e3, m: 1e6, million: 1e6, tr: 1e6, triệu: 1e6 };
const SCALE = String.raw`(?:\s?(${Object.keys(SCALES).join("|")})(?!\p{L}))?`;
const CODE = "AUD|CAD|EUR|GBP|NZD|SGD|USD|VND";
const MONEY = [
  // $2,890 and EUR 20
  new RegExp(String.raw`(?:[$€£₫]|\b(?:${CODE}))\s?(${NUMBER})${SCALE}`, "giu"),
  // 2.890.000đ, 20$ and 20 euros
  new RegExp(String.raw`(${NUMBER})${SCALE}\s?(?:[€£₫]|\$(?!\s?\d)|(?:đ|đồng|dollars?|euros?|${CODE})(?!\p{L}))`, "giu"),
  // 200k and 2 triệu, which need no currency to be a price
  new RegExp(String.raw`(${NUMBER})\s?(k|tr|nghìn|ngàn|triệu)(?!\p{L})`, "giu"),
];
const PERCENT = /(\d+(?:[.,]\d+)?)\s?(?:%|per\s?cent|phần trăm)/giu;

export interface Evidence {
  amounts: ReadonlySet<number>;
  percentages: ReadonlySet<number>;
}

/** Collects every number a tool returned that a reply could repeat as a price or a percentage. */
export function collectEvidence(toolResults: readonly unknown[]): Evidence {
  const amounts = new Set<number>();
  const percentages = new Set<number>();
  const visit = (value: unknown, key = ""): void => {
    if (typeof value === "number") {
      if (/price|total|deposit|fee|cost/i.test(key)) amounts.add(value);
    } else if (typeof value === "string") {
      for (const amount of amountsIn(value)) amounts.add(amount);
      for (const percent of percentagesIn(value)) percentages.add(percent);
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item, key);
    } else if (value && typeof value === "object") {
      for (const [name, item] of Object.entries(value)) visit(item, name);
    }
  };
  for (const result of toolResults) visit(result);
  return { amounts, percentages };
}

/** Returns what is wrong with the reply, in words the model can act on. Empty when it may be sent. */
export function checkReply(text: string, evidence: Evidence, budget?: number): string[] {
  const problems: string[] = [];
  if (text.length > MAX_REPLY_LENGTH) problems.push(`Too long for a chat: ${text.length} characters, at most ${MAX_REPLY_LENGTH}.`);
  if (/\*\*|^#+\s|\]\(/m.test(text)) problems.push("Write plain text. Chat apps do not show Markdown.");
  for (const amount of amountsIn(text)) {
    // Only the saved budget may be repeated. Any other number the customer names could be an invented price.
    if (!evidence.amounts.has(amount) && amount !== budget) problems.push(`The price ${amount} did not come from the catalogue or a quote. Look it up or leave it out.`);
  }
  for (const percent of percentagesIn(text)) {
    if (!evidence.percentages.has(percent)) problems.push(`${percent}% is not in our information. Do not state or promise it.`);
  }
  return problems;
}

function amountsIn(text: string): Set<number> {
  return new Set(MONEY.flatMap((pattern) => [...text.matchAll(pattern)].map(([, digits = "", scale]) => roundMoney(toNumber(digits) * (SCALES[scale?.toLowerCase() ?? ""] ?? 1)))));
}

function percentagesIn(text: string): number[] {
  return [...text.matchAll(PERCENT)].map(([, digits = ""]) => Number(digits.replace(",", ".")));
}

/** Reads 2,890.50 and 2.890,50 alike: a last group of one or two digits is the fraction. */
export function toNumber(digits: string): number {
  const fraction = /[.,](\d{1,2})$/.exec(digits)?.[1];
  const whole = (fraction ? digits.slice(0, -fraction.length - 1) : digits).replace(/\D/g, "");
  return Number(`${whole}.${fraction ?? 0}`);
}
