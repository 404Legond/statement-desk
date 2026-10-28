import type { Category, Rule } from "../types";

export const DEFAULT_CATEGORIES: Category[] = [
  { id: "paycheck", name: "Paycheck", kind: "income", taxLine: "w2-wages", defaultTreatment: "personal", deductible: false },
  { id: "deposit", name: "Deposit", kind: "income", taxLine: "schc-1", defaultTreatment: "business", deductible: false },
  { id: "refund", name: "Refund", kind: "income", taxLine: "schc-6", defaultTreatment: "business", deductible: false },
  { id: "food", name: "Food", kind: "expenditure", taxLine: "schc-24b", defaultTreatment: "personal", deductible: false },
  { id: "groceries", name: "Groceries", kind: "expenditure", taxLine: "personal", defaultTreatment: "personal", deductible: false },
  { id: "rent", name: "Rent", kind: "expenditure", taxLine: "schc-20b", defaultTreatment: "personal", deductible: false },
  { id: "utilities", name: "Utilities", kind: "expenditure", taxLine: "schc-25", defaultTreatment: "personal", deductible: false },
  { id: "subscriptions", name: "Subscriptions", kind: "expenditure", taxLine: "schc-18", defaultTreatment: "business", deductible: true },
  { id: "transportation", name: "Transportation", kind: "expenditure", taxLine: "schc-9", defaultTreatment: "business", deductible: true },
  { id: "shopping", name: "Shopping", kind: "expenditure", taxLine: "schc-22", defaultTreatment: "personal", deductible: false },
  { id: "entertainment", name: "Entertainment", kind: "expenditure", taxLine: "nondeductible", defaultTreatment: "personal", deductible: false },
  { id: "fees", name: "Fees", kind: "expenditure", taxLine: "schc-27a", defaultTreatment: "business", deductible: true },
  { id: "transfers", name: "Transfers", kind: "either", taxLine: "transfer", defaultTreatment: "personal", deductible: false },
];

/** Optional starter rule templates. Never auto-inserted — the user adds each with one click. */
export const STARTER_RULE_TEMPLATES: Omit<Rule, "id">[] = [
  { pattern: "netflix", matchField: "any", category: "subscriptions", enabled: true },
  { pattern: "spotify", matchField: "any", category: "subscriptions", enabled: true },
  { pattern: "uber*", matchField: "description", category: "transportation", enabled: true },
  { pattern: "payroll", matchField: "description", category: "paycheck", enabled: true },
  { pattern: "*monthly*fee*", matchField: "description", category: "fees", enabled: true },
];
