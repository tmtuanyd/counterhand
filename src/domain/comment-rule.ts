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

export function privateReply(firstName: string, product: { name: string; price: number; rangeKm: number; stock: number }): string {
  const stock = product.stock > 0 ? "It's in stock" : "It's on back order";
  return `Hi ${firstName}, thanks for asking about the ${product.name}. It's A$${product.price.toLocaleString("en-AU")} and rides up to ${product.rangeKm} km on a charge. ${stock}. Is it for commuting, family trips or something else?`;
}
