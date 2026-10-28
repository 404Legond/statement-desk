import type { Category, TransactionType } from "../types";

export type TaxLineKind = "income" | "contra-income" | "expense" | "exclude";

export type TaxLine = {
  id: string;
  label: string;
  form: string;
  line: string;
  kind: TaxLineKind;
};

/**
 * Common US individual lines a sole proprietor maps onto.
 * This is a labeling aid for a preparer, not tax advice.
 */
export const TAX_LINES: readonly TaxLine[] = [
  { id: "unmapped", label: "Unmapped — choose a tax line", form: "Needs a line", line: "—", kind: "expense" },
  { id: "schc-1", label: "Gross receipts or sales", form: "Schedule C", line: "1", kind: "income" },
  { id: "schc-2", label: "Returns and allowances", form: "Schedule C", line: "2", kind: "contra-income" },
  { id: "schc-6", label: "Other income", form: "Schedule C", line: "6", kind: "income" },
  { id: "w2-wages", label: "W-2 wages (not Schedule C)", form: "Form 1040", line: "1a", kind: "income" },
  { id: "personal-income", label: "Personal income", form: "Informational", line: "—", kind: "income" },
  { id: "schc-8", label: "Advertising", form: "Schedule C", line: "8", kind: "expense" },
  { id: "schc-9", label: "Car and truck expenses", form: "Schedule C", line: "9", kind: "expense" },
  { id: "schc-10", label: "Commissions and fees", form: "Schedule C", line: "10", kind: "expense" },
  { id: "schc-11", label: "Contract labor", form: "Schedule C", line: "11", kind: "expense" },
  { id: "schc-15", label: "Insurance (other than health)", form: "Schedule C", line: "15", kind: "expense" },
  { id: "schc-16b", label: "Other interest", form: "Schedule C", line: "16b", kind: "expense" },
  { id: "schc-17", label: "Legal and professional services", form: "Schedule C", line: "17", kind: "expense" },
  { id: "schc-18", label: "Office expense", form: "Schedule C", line: "18", kind: "expense" },
  { id: "schc-20b", label: "Rent — other business property", form: "Schedule C", line: "20b", kind: "expense" },
  { id: "schc-21", label: "Repairs and maintenance", form: "Schedule C", line: "21", kind: "expense" },
  { id: "schc-22", label: "Supplies", form: "Schedule C", line: "22", kind: "expense" },
  { id: "schc-23", label: "Taxes and licenses", form: "Schedule C", line: "23", kind: "expense" },
  { id: "schc-24a", label: "Travel", form: "Schedule C", line: "24a", kind: "expense" },
  { id: "schc-24b", label: "Deductible meals", form: "Schedule C", line: "24b", kind: "expense" },
  { id: "schc-25", label: "Utilities", form: "Schedule C", line: "25", kind: "expense" },
  { id: "schc-27a", label: "Other expenses", form: "Schedule C", line: "27a", kind: "expense" },
  { id: "transfer", label: "Transfer — excluded from tax totals", form: "Excluded", line: "—", kind: "exclude" },
  { id: "nondeductible", label: "Not deductible", form: "Excluded", line: "—", kind: "exclude" },
  { id: "personal", label: "Personal expense", form: "Informational", line: "—", kind: "exclude" },
] as const;

const BY_ID = new Map(TAX_LINES.map((line) => [line.id, line]));

export function taxLineById(id: string | undefined): TaxLine {
  if (id && BY_ID.has(id)) return BY_ID.get(id)!;
  return BY_ID.get("unmapped")!;
}

/** Known built-in categories keep a default line even if an older database row omitted it. */
const DEFAULT_LINE_BY_CATEGORY: Record<string, string> = {
  paycheck: "w2-wages",
  deposit: "schc-1",
  refund: "schc-6",
  food: "schc-24b",
  groceries: "personal",
  rent: "schc-20b",
  utilities: "schc-25",
  subscriptions: "schc-18",
  transportation: "schc-9",
  shopping: "schc-22",
  entertainment: "nondeductible",
  fees: "schc-27a",
  transfers: "transfer",
};

const DEFAULT_TREATMENT: Record<string, "business" | "personal"> = {
  paycheck: "personal",
  deposit: "business",
  refund: "business",
  food: "personal",
  groceries: "personal",
  rent: "personal",
  utilities: "personal",
  subscriptions: "business",
  transportation: "business",
  shopping: "personal",
  entertainment: "personal",
  fees: "business",
  transfers: "personal",
};

const DEFAULT_DEDUCTIBLE: Record<string, boolean> = {
  paycheck: false,
  deposit: false,
  refund: false,
  food: false,
  groceries: false,
  rent: false,
  utilities: false,
  subscriptions: true,
  transportation: true,
  shopping: false,
  entertainment: false,
  fees: true,
  transfers: false,
};

export function categoryTaxLineId(cat: Category | undefined): string {
  if (!cat) return "unmapped";
  if (cat.taxLine && BY_ID.has(cat.taxLine)) return cat.taxLine;
  return DEFAULT_LINE_BY_CATEGORY[cat.id] ?? "unmapped";
}

export function categoryDefaultTreatment(cat: Category | undefined): "business" | "personal" | undefined {
  if (!cat) return undefined;
  if (cat.defaultTreatment) return cat.defaultTreatment;
  return DEFAULT_TREATMENT[cat.id];
}

export function categoryDeductibleDefault(cat: Category | undefined): boolean {
  if (!cat) return false;
  if (typeof cat.deductible === "boolean") return cat.deductible;
  return DEFAULT_DEDUCTIBLE[cat.id] ?? false;
}

export function taxLinesForKind(kind: TransactionType | "either"): TaxLine[] {
  return TAX_LINES.filter((line) => {
    if (line.id === "unmapped") return true;
    if (kind === "income") return line.kind === "income" || line.kind === "contra-income" || line.kind === "exclude";
    if (kind === "expenditure") return line.kind === "expense" || line.kind === "exclude";
    return true;
  });
}
