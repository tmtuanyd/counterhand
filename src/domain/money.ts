export const CURRENCIES = ["AUD", "CAD", "EUR", "GBP", "NZD", "SGD", "USD", "VND"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** "A$2,890", "$19.99", "₫2,890,000" */
export function formatMoney(amount: number, currency: Currency): string {
  return new Intl.NumberFormat("en", { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" }).format(amount);
}

/** Adds and multiplies without the dust that binary fractions leave. */
export function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}
