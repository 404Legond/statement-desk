import type { Category, Rule } from "../types";

/**
 * Schedule C expense lines. Insurance and licenses is mapped to line 15
 * (insurance). Licenses themselves belong on line 23 (taxes and licenses).
 */
export const BUSINESS_EXPENSE_CATEGORIES: Category[] = [
  { id: "biz-advertising", name: "Advertising", kind: "expenditure", taxLine: "schc-8", defaultTreatment: "business", deductible: true },
  { id: "biz-vehicle", name: "Vehicle / business mileage", kind: "expenditure", taxLine: "schc-9", defaultTreatment: "business", deductible: true },
  { id: "biz-insurance", name: "Insurance and licenses", kind: "expenditure", taxLine: "schc-15", defaultTreatment: "business", deductible: true },
  { id: "biz-supplies", name: "Supplies and materials", kind: "expenditure", taxLine: "schc-22", defaultTreatment: "business", deductible: true },
  { id: "biz-phone", name: "Phone and internet (business portion)", kind: "expenditure", taxLine: "schc-25", defaultTreatment: "business", deductible: true },
  { id: "biz-other", name: "Other business expenses", kind: "expenditure", taxLine: "schc-27a", defaultTreatment: "business", deductible: true },
];

/**
 * Everyday categories stay unspecified until a row is marked.
 * The Schedule C categories above default to business and keep their tax line.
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
  ...BUSINESS_EXPENSE_CATEGORIES,
];

/** Optional starter rule templates. Never auto-inserted — the user adds each with one click. */
export const STARTER_RULE_TEMPLATES: Omit<Rule, "id">[] = [
  { pattern: "netflix", matchField: "any", category: "subscriptions", enabled: true },
  { pattern: "spotify", matchField: "any", category: "subscriptions", enabled: true },
  { pattern: "uber*", matchField: "description", category: "transportation", enabled: true },
  { pattern: "payroll", matchField: "description", category: "paycheck", enabled: true },
  { pattern: "*monthly*fee*", matchField: "description", category: "fees", enabled: true },
];
