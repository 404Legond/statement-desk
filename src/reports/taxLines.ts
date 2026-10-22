/** Income & Expenditure statement lines for a business tax year. */

export type TaxLineKind = "income" | "expense";

export type TaxLineDef = {
  id: string;
  /** Exact label shown on the statement / Excel. */
  label: string;
  kind: TaxLineKind;
  /** Category ids and display names that roll into this line (case-insensitive). */
  aliases: string[];
  /** Built-in guideline lines vs user-added worksheet lines. */
  builtin?: boolean;
};

/** Order matches the owner's sample guideline, plus intermittent / discretionary. */
export const BUILTIN_TAX_LINES: TaxLineDef[] = [
  {
    id: "income",
    label: "Income",
    kind: "income",
    builtin: true,
    aliases: ["income", "paycheck", "deposit", "refund", "revenue", "sales", "gross receipts"],
  },
  {
    id: "supplies-and-materials",
    label: "Supplies and materials",
    kind: "expense",
    builtin: true,
    aliases: [
      "supplies-and-materials",
      "supplies and materials",
      "supplies",
      "supply",
      "materials",
      "shopping",
      "hardware",
    ],
  },
  {
    id: "vehicle-business-mileage",
    label: "Vehicle / business mileage",
    kind: "expense",
    builtin: true,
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
    builtin: true,
    aliases: ["advertising", "ads", "marketing", "promotion"],
  },
  {
    id: "insurance-and-licenses",
    label: "Insurance and licenses",
    kind: "expense",
    builtin: true,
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
    builtin: true,
    aliases: [
      "phone-and-internet",
      "phone and internet (business portion)",
      "phone and internet",
      "phone/net",
      "phone",
      "internet",
      "utilities",
      "telecom",
    ],
  },
  {
    id: "intermittent-expenses",
    label: "Intermittent expenses",
    kind: "expense",
    builtin: true,
    aliases: ["intermittent-expenses", "intermittent expenses", "intermittent", "occasional", "one-off"],
  },
  {
    id: "discretionary-expenses",
    label: "Discretionary expenses",
    kind: "expense",
    builtin: true,
    aliases: ["discretionary-expenses", "discretionary expenses", "discretionary", "optional", "nice-to-have"],
  },
  {
    id: "other-business-expenses",
    label: "Other business expenses",
    kind: "expense",
    builtin: true,
    aliases: [
      "other-business-expenses",
      "other business expenses",
      "other",
      "fees",
      "subscriptions",
      "sub",
      "gen-exp",
      "gen exp",
      "general expenses",
      "entertainment",
      "food",
      "groceries",
      "rent",
      "office",
    ],
  },
];

/** @deprecated alias — prefer BUILTIN_TAX_LINES */
export const TAX_LINES = BUILTIN_TAX_LINES;

export const TAX_EXPENSE_LINE_IDS = BUILTIN_TAX_LINES.filter((l) => l.kind === "expense").map((l) => l.id);

export type TaxLineId = string;

export function mergeTaxLines(extra: TaxLineDef[] = []): TaxLineDef[] {
  const seen = new Set(BUILTIN_TAX_LINES.map((l) => l.id));
  const out = [...BUILTIN_TAX_LINES];
  for (const line of extra) {
    if (seen.has(line.id)) continue;
    seen.add(line.id);
    out.push({ ...line, kind: "expense", builtin: false });
  }
  return out;
}

export function expenseLineIds(lines: TaxLineDef[]): string[] {
  return lines.filter((l) => l.kind === "expense").map((l) => l.id);
}

function aliasIndex(lines: TaxLineDef[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const line of lines) {
    m.set(line.id.toLowerCase(), line.id);
    for (const a of line.aliases) m.set(a.toLowerCase(), line.id);
    m.set(line.label.toLowerCase(), line.id);
  }
  return m;
}

/** Resolve a ledger category id/name onto a tax line. Income rows always map to Income. */
export function resolveTaxLineId(
  t: { type: "income" | "expenditure"; category?: string },
  categoryNameById?: Map<string, string>,
  lines: TaxLineDef[] = BUILTIN_TAX_LINES,
): string {
  if (t.type === "income") return "income";
  const index = aliasIndex(lines);
  const fallback = lines.find((l) => l.id === "other-business-expenses")?.id ?? "other-business-expenses";
  const raw = (t.category ?? "").trim();
  if (!raw) return fallback;
  const direct = index.get(raw.toLowerCase());
  if (direct && direct !== "income") return direct;
  const name = categoryNameById?.get(raw);
  if (name) {
    const byName = index.get(name.toLowerCase());
    if (byName && byName !== "income") return byName;
  }
  return fallback;
}

export function slugLineId(label: string, taken: Iterable<string>): string {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "expense-line";
  const used = new Set(taken);
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  return id;
}

/** Quick-add presets for new expense lines that arise mid-year. */
export const EXPENSE_LINE_PRESETS: { label: string; id?: string }[] = [
  { label: "Travel" },
  { label: "Professional services" },
  { label: "Equipment" },
  { label: "Training & education" },
  { label: "Repairs & maintenance" },
  { label: "Meals (business)" },
];
