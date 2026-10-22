import type { Category, Rule } from "../types";

/**
 * Categories for the ledger + Import brain.
 * Spend tax lines match the 2025 Income & Expenditure guideline order.
 */
export const DEFAULT_CATEGORIES: Category[] = [
  // Income
  { id: "income", name: "Income", kind: "income" },
  { id: "paycheck", name: "Paycheck", kind: "income" },
  { id: "deposit", name: "Deposit", kind: "income" },
  { id: "refund", name: "Refund", kind: "income" },

  // Tax-year spend lines (guideline order)
  { id: "supplies-and-materials", name: "Supplies and materials", kind: "expenditure" },
  { id: "vehicle-business-mileage", name: "Vehicle / business mileage", kind: "expenditure" },
  { id: "advertising", name: "Advertising", kind: "expenditure" },
  { id: "insurance-and-licenses", name: "Insurance and licenses", kind: "expenditure" },
  { id: "phone-and-internet", name: "Phone and internet (business portion)", kind: "expenditure" },
  { id: "other-business-expenses", name: "Other business expenses", kind: "expenditure" },

  // Everyday helpers (roll into Other on the tax statement)
  { id: "fees", name: "Fees", kind: "expenditure" },
  { id: "sub", name: "Sub", kind: "expenditure" },
  { id: "gen-exp", name: "Gen Exp", kind: "expenditure" },
  { id: "supply", name: "Supply", kind: "expenditure" },

  // Extra personal buckets
  { id: "intermittent-expenses", name: "Intermittent expenses", kind: "expenditure" },
  { id: "discretionary-expenses", name: "Discretionary expenses", kind: "expenditure" },
  { id: "food", name: "Food", kind: "expenditure" },
  { id: "groceries", name: "Groceries", kind: "expenditure" },
  { id: "rent", name: "Rent", kind: "expenditure" },
  { id: "utilities", name: "Utilities", kind: "expenditure" },
  { id: "subscriptions", name: "Subscriptions", kind: "expenditure" },
  { id: "transportation", name: "Transportation", kind: "expenditure" },
  { id: "shopping", name: "Shopping", kind: "expenditure" },
  { id: "entertainment", name: "Entertainment", kind: "expenditure" },
  { id: "transfers", name: "Transfers", kind: "either" },
];

/**
 * Vendor / store recognition templates.
 * Never auto-inserted into an existing rules list — user adds with one click,
 * except a fresh DB seeds DEFAULT_VENDOR_RULES once when rules are empty.
 */
export const STARTER_RULE_TEMPLATES: Omit<Rule, "id">[] = [
  // Income
  { pattern: "payroll", matchField: "description", category: "paycheck", enabled: true },
  { pattern: "zelle from*", matchField: "description", category: "deposit", enabled: true },
  { pattern: "zelle payment*", matchField: "description", category: "deposit", enabled: true },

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
  { pattern: "uline", matchField: "any", category: "supplies-and-materials", enabled: true },

  // Vehicle / business mileage
  { pattern: "shell", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "chevron", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "exxon", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "exxonmobil", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "mobil oil", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "costco gas", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "*gas station*", matchField: "description", category: "vehicle-business-mileage", enabled: true },
  { pattern: "parking", matchField: "description", category: "vehicle-business-mileage", enabled: true },
  { pattern: "uber*", matchField: "description", category: "vehicle-business-mileage", enabled: true },
  { pattern: "lyft*", matchField: "description", category: "vehicle-business-mileage", enabled: true },
  { pattern: "ezpass", matchField: "any", category: "vehicle-business-mileage", enabled: true },
  { pattern: "ez pass", matchField: "any", category: "vehicle-business-mileage", enabled: true },

  // Advertising
  { pattern: "facebook ads", matchField: "any", category: "advertising", enabled: true },
  { pattern: "meta ads", matchField: "any", category: "advertising", enabled: true },
  { pattern: "google ads", matchField: "any", category: "advertising", enabled: true },
  { pattern: "google*ads*", matchField: "description", category: "advertising", enabled: true },
  { pattern: "tiktok ads", matchField: "any", category: "advertising", enabled: true },

  // Insurance and licenses
  { pattern: "geico", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "state farm", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "progressive", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "allstate", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "usaa", matchField: "any", category: "insurance-and-licenses", enabled: true },
  { pattern: "license fee", matchField: "description", category: "insurance-and-licenses", enabled: true },
  { pattern: "business license", matchField: "description", category: "insurance-and-licenses", enabled: true },
  { pattern: "dmv", matchField: "any", category: "insurance-and-licenses", enabled: true },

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

  // Other / helpers
  { pattern: "netflix", matchField: "any", category: "sub", enabled: true },
  { pattern: "spotify", matchField: "any", category: "sub", enabled: true },
  { pattern: "hulu", matchField: "any", category: "sub", enabled: true },
  { pattern: "disney+", matchField: "any", category: "sub", enabled: true },
  { pattern: "apple.com/bill", matchField: "any", category: "sub", enabled: true },
  { pattern: "amazon prime", matchField: "any", category: "sub", enabled: true },
  { pattern: "*subscription*", matchField: "description", category: "sub", enabled: true },
  { pattern: "*monthly*fee*", matchField: "description", category: "fees", enabled: true },
  { pattern: "*service charge*", matchField: "description", category: "fees", enabled: true },
  { pattern: "*overdraft*", matchField: "description", category: "fees", enabled: true },
  { pattern: "starbucks", matchField: "any", category: "gen-exp", enabled: true },
  { pattern: "mcdonald", matchField: "any", category: "gen-exp", enabled: true },
  { pattern: "doordash", matchField: "any", category: "gen-exp", enabled: true },
];

/** Seeded on a fresh rules store so vendor recognition works out of the box. */
export const DEFAULT_VENDOR_RULES: Rule[] = STARTER_RULE_TEMPLATES.filter((t) =>
  [
    "supplies-and-materials",
    "vehicle-business-mileage",
    "advertising",
    "insurance-and-licenses",
    "phone-and-internet",
    "other-business-expenses",
    "sub",
    "fees",
    "gen-exp",
    "deposit",
    "paycheck",
  ].includes(t.category),
).map((t, i) => ({
  id: `vendor-${t.category}-${i + 1}`,
  ...t,
}));
