import type { Category, Rule } from "../types";

/** Personal + business tax-year categories. Tax expense labels match the I&E statement. */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: "paycheck", name: "Paycheck", kind: "income" },
  { id: "deposit", name: "Deposit", kind: "income" },
  { id: "refund", name: "Refund", kind: "income" },
  { id: "income", name: "Income", kind: "income" },
  { id: "supplies-and-materials", name: "Supplies and materials", kind: "expenditure" },
  { id: "vehicle-business-mileage", name: "Vehicle / business mileage", kind: "expenditure" },
  { id: "advertising", name: "Advertising", kind: "expenditure" },
  { id: "insurance-and-licenses", name: "Insurance and licenses", kind: "expenditure" },
  { id: "phone-and-internet", name: "Phone and internet (business portion)", kind: "expenditure" },
  { id: "intermittent-expenses", name: "Intermittent expenses", kind: "expenditure" },
  { id: "discretionary-expenses", name: "Discretionary expenses", kind: "expenditure" },
  { id: "other-business-expenses", name: "Other business expenses", kind: "expenditure" },
  { id: "food", name: "Food", kind: "expenditure" },
  { id: "groceries", name: "Groceries", kind: "expenditure" },
  { id: "rent", name: "Rent", kind: "expenditure" },
  { id: "utilities", name: "Utilities", kind: "expenditure" },
  { id: "subscriptions", name: "Subscriptions", kind: "expenditure" },
  { id: "transportation", name: "Transportation", kind: "expenditure" },
  { id: "shopping", name: "Shopping", kind: "expenditure" },
  { id: "entertainment", name: "Entertainment", kind: "expenditure" },
  { id: "fees", name: "Fees", kind: "expenditure" },
  { id: "transfers", name: "Transfers", kind: "either" },
];

/**
 * Vendor / store recognition templates.
 * Never auto-inserted into an existing rules list — user adds with one click,
 * except a fresh DB seeds DEFAULT_VENDOR_RULES once when rules are empty.
 */
export const STARTER_RULE_TEMPLATES: Omit<Rule, "id">[] = [
  // Subscriptions / personal
  { pattern: "netflix", matchField: "any", category: "subscriptions", enabled: true },
  { pattern: "spotify", matchField: "any", category: "subscriptions", enabled: true },
  { pattern: "uber*", matchField: "description", category: "transportation", enabled: true },
  { pattern: "payroll", matchField: "description", category: "paycheck", enabled: true },
  { pattern: "*monthly*fee*", matchField: "description", category: "fees", enabled: true },

  // Supplies and materials
  { pattern: "home depot", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "homedepot", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "lowe's", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "lowes", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "harbor freight", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "menards", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "ace hardware", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "staples", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "office depot", matchField: "any", category: "supplies-and-materials", enabled: true },
  { pattern: "officemax", matchField: "any", category: "supplies-and-materials", enabled: true },

  // Phone and internet
  { pattern: "boost mobile", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "boostmobile", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "verizon", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "at&t", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "att wireless", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "t-mobile", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "tmobile", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "comcast", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "xfinity", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "spectrum", matchField: "any", category: "phone-and-internet", enabled: true },
  { pattern: "cox communications", matchField: "any", category: "phone-and-internet", enabled: true },

  // Vehicle / mileage
  { pattern: "shell oil", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "chevron", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "exxon", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "mobil ", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "costco gas", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "parking", matchField: "description", category: "vehicle-business-mileage", enabled: true },

  // Advertising
  { pattern: "facebook ads", matchField: "any", category: "advertising", enabled: true },
  { pattern: "meta ads", matchField: "any", category: "advertising", enabled: true },
  { pattern: "google ads", matchField: "any", category: "advertising", enabled: true },
  { pattern: "google*ads*", matchField: "description", category: "advertising", enabled: true },

  // Insurance and licenses
  { pattern: "geico", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "state farm", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "progressive", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "allstate", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "license fee", matchField: "description", category: "insurance-and-licenses", enabled: true },
];

/** Seeded on a fresh rules store so vendor recognition works out of the box. */
export const DEFAULT_VENDOR_RULES: Rule[] = STARTER_RULE_TEMPLATES.filter((t) =>
  [
    "supplies-and-materials",
    "phone-and-internet",
    "vehicle-business-mileage",
    "advertising",
    "insurance-and-licenses",
  ].includes(t.category),
).map((t, i) => ({
  id: `vendor-${t.category}-${i + 1}`,
  ...t,
}));
