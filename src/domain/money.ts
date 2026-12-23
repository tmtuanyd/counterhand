export function formatMoney(dollars: number): string {
  return `A$${dollars.toLocaleString("en-AU")}`;
}
