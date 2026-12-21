import type { LineItemInterface } from "@/hooks/useApi";

export function calculateEventTotal(lineItems: LineItemInterface[], excluded: string[]): number {
  return lineItems.reduce((sum, item) => excluded.includes(item.id) ? sum : sum + item.amount, 0);
}
