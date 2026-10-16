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
    default:
      return rows;
  }
}
