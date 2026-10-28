export type TransactionType = "income" | "expenditure";

/** Personal vs business. Absent means the row is unspecified and is not deducted. */
export type TaxTreatment = "business" | "personal";

export type Transaction = {
  id: string;
  date: string; // ISO date YYYY-MM-DD
  description: string;
  /** Positive dollar view of `amountCents` (cents / 100). Do not sum this field. */
  amount: number;
  /** Canonical non-negative integer cents. Preferred over `amount` for all math. */
  amountCents?: number;
  type: TransactionType;
  /** Category id. Older rows may still hold a display name; the ledger resolves either. */
  category: string;
  account?: string;
  /** Optional cleaned payee/merchant name; falls back to description for matching. */
  merchant?: string;
  needsReview: boolean;
  sourceStatementId?: string;
  /** Legacy: sample rows from pre-release builds; purged on load. */
  demo?: boolean;
  /** Overrides the category default. Absent = unspecified, never silently deducted. */
  taxTreatment?: TaxTreatment;
  /** When set, overrides the category deductible default. */
  deductible?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Category = {
  id: string;
  name: string;
  kind: TransactionType | "either";
  /** Id from the tax-line list. Known built-in ids still resolve when this is absent. */
  taxLine?: string;
  defaultTreatment?: TaxTreatment;
  /** Business expenses on this category deduct only when this is not false. */
  deductible?: boolean;
};

export type AuditAction = "create" | "update" | "delete" | "import" | "categorize" | "restore" | "erase";

export type AuditEntry = {
  id: string;
  at: string;
  action: AuditAction;
  transactionId?: string;
  summary: string;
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
