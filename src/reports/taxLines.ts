/** Canonical Income & Expenditure statement lines for a business tax year. */

export type TaxLineId =
  | "income"
  | "supplies-and-materials"
  | "vehicle-business-mileage"
  | "advertising"
  | "insurance-and-licenses"
  | "phone-and-internet"
  | "other-business-expenses";

export type TaxLineDef = {
  id: TaxLineId;
  /** Exact label shown on the statement / Excel. */
  label: string;
  kind: "income" | "expense";
  /** Category ids and display names that roll into this line (case-insensitive). */
  aliases: string[];
};

/** Order matches the owner's sample guideline. */
export const TAX_LINES: TaxLineDef[] = [
  {
    id: "income",
    label: "Income",
    kind: "income",
    aliases: ["income", "paycheck", "deposit", "refund", "revenue", "sales", "gross receipts"],
  },
  {
    id: "supplies-and-materials",
    label: "Supplies and materials",
    kind: "expense",
    aliases: [
      "supplies-and-materials",
      "supplies and materials",
      "supplies",
      "materials",
      "shopping",
      "hardware",
    ],
  },
  {
    id: "vehicle-business-mileage",
    label: "Vehicle / business mileage",
    kind: "expense",
    aliases: [
      "vehicle-business-mileage",
      "vehicle / business mileage",
      "vehicle",
      "mileage",
      "transportation",
      "fuel",
      "gas",
      "parking",
    ],
  },
  {
    id: "advertising",
    label: "Advertising",
    kind: "expense",
    aliases: ["advertising", "ads", "marketing", "promotion"],
  },
  {
    id: "insurance-and-licenses",
    label: "Insurance and licenses",
    kind: "expense",
    aliases: [
      "insurance-and-licenses",
      "insurance and licenses",
      "insurance",
      "licenses",
      "license",
      "permits",
    ],
  },
  {
    id: "phone-and-internet",
    label: "Phone and internet (business portion)",
    kind: "expense",
    aliases: [
      "phone-and-internet",
      "phone and internet (business portion)",
      "phone and internet",
      "phone",
      "internet",
      "utilities",
      "telecom",
    ],
  },
  {
    id: "other-business-expenses",
    label: "Other business expenses",
    kind: "expense",
    aliases: [
      "other-business-expenses",
      "other business expenses",
      "other",
      "fees",
      "subscriptions",
      "entertainment",
      "food",
      "groceries",
      "rent",
      "office",
    ],
  },
];

export const TAX_EXPENSE_LINE_IDS = TAX_LINES.filter((l) => l.kind === "expense").map((l) => l.id);

const ALIAS_INDEX = (() => {
  const m = new Map<string, TaxLineId>();
  for (const line of TAX_LINES) {
    for (const a of line.aliases) m.set(a.toLowerCase(), line.id);
  }
  return m;
})();

/** Resolve a ledger category id/name onto a tax line. Income rows always map to Income. */
export function resolveTaxLineId(
  t: { type: "income" | "expenditure"; category?: string },
  categoryNameById?: Map<string, string>,
): TaxLineId {
  if (t.type === "income") return "income";
  const raw = (t.category ?? "").trim();
  if (!raw) return "other-business-expenses";
  const direct = ALIAS_INDEX.get(raw.toLowerCase());
  if (direct && direct !== "income") return direct;
  const name = categoryNameById?.get(raw);
  if (name) {
    const byName = ALIAS_INDEX.get(name.toLowerCase());
    if (byName && byName !== "income") return byName;
  }
  return "other-business-expenses";
}
