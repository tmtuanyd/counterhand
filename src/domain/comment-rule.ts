import { formatMoney, type Currency } from "./money";

export interface CommentRule {
  keywords: string[];
  isEnabled: boolean;
}

/** True when the comment contains one of the keywords as a whole word or phrase. */
export function matchesRule(comment: string, rule: CommentRule): boolean {
  if (!rule.isEnabled) return false;
  const words = ` ${normalise(comment)} `;
  return rule.keywords.some((keyword) => {
    const wanted = normalise(keyword);
    return wanted !== "" && words.includes(` ${wanted} `);
  });
}

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}$]+/gu, " ")
    .trim();
}

export function publicReply(firstName: string): string {
  return `Hi ${firstName}, we've sent you a message with the details.`;
}

export function privateReply(firstName: string, product: { name: string; price: number; stock: number | null }, currency: Currency): string {
  const stock = product.stock === 0 ? "on back order" : "available now";
  return `Hi ${firstName}, thanks for asking about the ${product.name}. It costs ${formatMoney(product.price, currency)} and is ${stock}. What do you need it for?`;
}
