export type TransactionType = "income" | "expenditure";

export type Transaction = {
  id: string;
  date: string; // ISO date YYYY-MM-DD
  description: string;
  amount: number; // always positive; type determines column
  type: TransactionType;
  category: string;
  account?: string;
  /** Optional cleaned payee/merchant name; falls back to description for matching. */
  merchant?: string;
  needsReview: boolean;
  sourceStatementId?: string;
  /** True for sample rows seeded on first run. */
  /** Legacy: sample rows from pre-release builds; purged on load. */
  demo?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Category = {
  id: string;
  name: string;
  kind: TransactionType | "either";
};

export type RuleMatchField = "description" | "merchant" | "any";

/** Local categorization rule. `pattern` is a case-insensitive contains-match,
 * or a simple glob when it has `*` / `?` (e.g. "NETFLIX*", "UBER *TRIP"). */
export type Rule = {
  id: string;
  pattern: string;
  matchField: RuleMatchField;
  /** Category id (see Category.id). */
  category: string;
  enabled: boolean;
};

/** @deprecated alias kept for older imports. */
export type CategorizationRule = Rule;

export type AppMeta = {
  schemaVersion: number;
  lastSavedAt: string | null;
};
