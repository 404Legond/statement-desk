import type { Category, Rule } from "../types";

/**
 * Names only. Nothing here is a business deduction until the user marks a row
 * business or personal and, for business, chooses a tax line.
 * Transfers stay on the transfer line so card payments are not income.
 */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: "paycheck", name: "Paycheck", kind: "income" },
  { id: "deposit", name: "Deposit", kind: "income" },
  { id: "refund", name: "Refund", kind: "income" },
  { id: "food", name: "Food", kind: "expenditure" },
  { id: "groceries", name: "Groceries", kind: "expenditure" },
  { id: "rent", name: "Rent", kind: "expenditure" },
  { id: "utilities", name: "Utilities", kind: "expenditure" },
  { id: "subscriptions", name: "Subscriptions", kind: "expenditure" },
  { id: "transportation", name: "Transportation", kind: "expenditure" },
  { id: "shopping", name: "Shopping", kind: "expenditure" },
  { id: "entertainment", name: "Entertainment", kind: "expenditure" },
  { id: "fees", name: "Fees", kind: "expenditure" },
  { id: "transfers", name: "Transfers", kind: "either", taxLine: "transfer" },
];

/** Optional starter rule templates. Never auto-inserted — the user adds each with one click. */
export const STARTER_RULE_TEMPLATES: Omit<Rule, "id">[] = [
  { pattern: "netflix", matchField: "any", category: "subscriptions", enabled: true },
  { pattern: "spotify", matchField: "any", category: "subscriptions", enabled: true },
  { pattern: "uber*", matchField: "description", category: "transportation", enabled: true },
  { pattern: "payroll", matchField: "description", category: "paycheck", enabled: true },
  { pattern: "*monthly*fee*", matchField: "description", category: "fees", enabled: true },
];
