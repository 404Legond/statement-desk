import { formatCents, numberToCents } from "../money";

export const formatMoney = (n: number) => formatCents(numberToCents(n) ?? 0);
export const formatAmount = (n: number) => formatCents(numberToCents(n) ?? 0, { symbol: false });
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${m}/${d}/${y.slice(2)}` : iso;
}
