import { amountCentsOf } from "../money";
import type { Transaction } from "../types";

export type ExportScope = "all" | "income" | "expenditure" | "needsReview";

/** Filter ledger rows for export — never invents data. */
export function filterByScope(rows: Transaction[], scope: ExportScope): Transaction[] {
  switch (scope) {
    case "income":
      return rows.filter((r) => r.type === "income");
    case "expenditure":
      return rows.filter((r) => r.type === "expenditure");
    case "needsReview":
      return rows.filter((r) => r.needsReview);
    case "all":
      return rows;
    default: {
      const _never: never = scope;
      return _never;
    }
  }
}

export type DateRange = { from?: string; to?: string };

/** Inclusive ISO date-range filter; empty bounds are open. */
export function filterByRange(rows: Transaction[], range: DateRange): Transaction[] {
  return rows.filter((r) => (!range.from || r.date >= range.from) && (!range.to || r.date <= range.to));
}

export type ScopeSummary = {
  count: number;
  incomeCents: number;
  spendCents: number;
  needsReview: number;
  first: string | null;
  last: string | null;
};

/** What exactly will be exported — whole-cent sums, no float drift. */
export function summarizeScope(rows: Transaction[]): ScopeSummary {
  let incomeCents = 0, spendCents = 0, needsReview = 0;
  let first: string | null = null, last: string | null = null;
  for (const r of rows) {
    const c = amountCentsOf(r);
    if (r.type === "income") incomeCents += c; else spendCents += c;
    if (r.needsReview) needsReview++;
    if (!first || r.date < first) first = r.date;
    if (!last || r.date > last) last = r.date;
  }
  return { count: rows.length, incomeCents, spendCents, needsReview, first, last };
}
