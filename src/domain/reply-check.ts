/**
 * The last check before a message written by a model leaves the shop. A wrong price or an
 * invented discount is a promise to a customer, so those may only come from what our own tools returned.
 */
export const MAX_REPLY_LENGTH = 700;

const MONEY = /(?:A?\$|AUD\s?)\s?(\d[\d,]*(?:\.\d+)?)/gi;
const PERCENT = /(\d+(?:\.\d+)?)\s?(?:%|per\s?cent)/gi;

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
      for (const amount of numbers(value, MONEY)) amounts.add(amount);
      for (const percent of numbers(value, PERCENT)) percentages.add(percent);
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
  for (const amount of numbers(text, MONEY)) {
    // Only the saved budget may be repeated. Any other number the customer names could be an invented price.
    if (!evidence.amounts.has(amount) && amount !== budget) problems.push(`$${amount} did not come from the catalogue or a quote. Look it up or leave it out.`);
  }
  for (const percent of numbers(text, PERCENT)) {
    if (!evidence.percentages.has(percent)) problems.push(`${percent}% is not in our information. Do not state or promise it.`);
  }
  return problems;
}

function numbers(text: string, pattern: RegExp): number[] {
  return [...text.matchAll(pattern)].map((match) => toNumber(match[1] ?? ""));
}

function toNumber(text: string): number {
  return Number(text.replaceAll(",", ""));
}
