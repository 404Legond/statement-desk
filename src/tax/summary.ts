import { amountCentsOf, formatCents, type Cents } from "../money";
import type { Category, Transaction } from "../types";
import { categoryDeductibleDefault, categoryDefaultTreatment, categoryTaxLineId, taxLineById } from "./lines";

export type TaxBuckets = {
  /** Business income that belongs on a Schedule C income line (line 2 already subtracted). */
  businessIncomeCents: Cents;
  deductibleExpenseCents: Cents;
  netProfitCents: Cents;
  personalIncomeCents: Cents;
  personalExpenseCents: Cents;
  excludedCents: Cents;
  unspecifiedCount: number;
  unspecifiedCents: Cents;
  needsReviewCount: number;
  unmappedCount: number;
};

export type TaxLineTotal = {
  id: string;
  label: string;
  form: string;
  line: string;
  kind: string;
  cents: Cents;
  count: number;
};

export type ClassifiedRow = {
  transaction: Transaction;
  categoryName: string;
  taxLineId: string;
  taxLineLabel: string;
  treatment: "business" | "personal" | "unspecified";
  deductible: boolean;
  role: "business-income" | "deductible" | "personal" | "excluded" | "unspecified" | "non-deductible";
};

export type TaxSummary = TaxBuckets & {
  from: string | null;
  to: string | null;
  year: number | null;
  count: number;
  lines: TaxLineTotal[];
  rows: ClassifiedRow[];
};

export function yearBounds(year: number): { from: string; to: string } {
  const y = String(year);
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

export function inDateRange(date: string, from?: string, to?: string): boolean {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function categoryName(cat: Category | undefined, id: string): string {
  if (!id) return "Uncategorized";
  return cat?.name ?? id;
}

export function classifyTransaction(tx: Transaction, cats: readonly Category[]): ClassifiedRow {
  const cat = cats.find((c) => c.id === tx.category) ?? cats.find((c) => c.name.toLowerCase() === tx.category.toLowerCase());
  const taxLineId = tx.category ? categoryTaxLineId(cat) : "unmapped";
  const line = taxLineById(taxLineId);
  const treatment = tx.taxTreatment ?? categoryDefaultTreatment(cat) ?? "unspecified";
  const deductibleFlag = typeof tx.deductible === "boolean" ? tx.deductible : categoryDeductibleDefault(cat);

  let role: ClassifiedRow["role"] = "unspecified";
  if (taxLineId === "transfer" || taxLineId === "nondeductible") {
    role = "excluded";
  } else if (treatment === "unspecified") {
    role = "unspecified";
  } else if (treatment === "personal" || taxLineId === "personal" || taxLineId === "personal-income" || taxLineId === "w2-wages") {
    role = "personal";
  } else if (tx.type === "income" || line.kind === "income" || line.kind === "contra-income") {
    role = "business-income";
  } else if (!deductibleFlag || taxLineId === "nondeductible") {
    role = "non-deductible";
  } else {
    role = "deductible";
  }

  return {
    transaction: tx,
    categoryName: categoryName(cat, tx.category),
    taxLineId,
    taxLineLabel: line.id === "unmapped" ? "Unmapped — choose a tax line" : `${line.form} line ${line.line} — ${line.label}`,
    treatment,
    deductible: role === "deductible",
    role,
  };
}

export function buildTaxSummary(
  transactions: readonly Transaction[],
  cats: readonly Category[],
  range: { from?: string; to?: string; year?: number } = {},
): TaxSummary {
  const from = range.from ?? (range.year ? yearBounds(range.year).from : undefined);
  const to = range.to ?? (range.year ? yearBounds(range.year).to : undefined);
  const rows = transactions
    .filter((tx) => inDateRange(tx.date, from, to))
    .map((tx) => classifyTransaction(tx, cats))
    .sort((a, b) => a.transaction.date.localeCompare(b.transaction.date) || a.transaction.id.localeCompare(b.transaction.id));

  let businessIncomeCents = 0;
  let deductibleExpenseCents = 0;
  let personalIncomeCents = 0;
  let personalExpenseCents = 0;
  let excludedCents = 0;
  let unspecifiedCount = 0;
  let unspecifiedCents = 0;
  let needsReviewCount = 0;
  let unmappedCount = 0;
  const lineMap = new Map<string, TaxLineTotal>();

  for (const row of rows) {
    const cents = amountCentsOf(row.transaction);
    if (row.transaction.needsReview) needsReviewCount += 1;
    if (row.taxLineId === "unmapped" && row.role !== "personal" && row.role !== "excluded") unmappedCount += 1;

    switch (row.role) {
      case "business-income": {
        const line = taxLineById(row.taxLineId);
        const signed = line.kind === "contra-income" || row.transaction.type === "expenditure" ? -cents : cents;
        businessIncomeCents += signed;
        addLine(lineMap, row, Math.abs(signed));
        break;
      }
      case "deductible":
        deductibleExpenseCents += cents;
        addLine(lineMap, row, cents);
        break;
      case "personal":
        if (row.transaction.type === "income") personalIncomeCents += cents;
        else personalExpenseCents += cents;
        break;
      case "excluded":
      case "non-deductible":
        excludedCents += cents;
        break;
      case "unspecified":
        unspecifiedCount += 1;
        unspecifiedCents += cents;
        break;
      default: {
        const _never: never = row.role;
        void _never;
      }
    }
  }

  return {
    from: from ?? null,
    to: to ?? null,
    year: range.year ?? null,
    count: rows.length,
    businessIncomeCents,
    deductibleExpenseCents,
    netProfitCents: businessIncomeCents - deductibleExpenseCents,
    personalIncomeCents,
    personalExpenseCents,
    excludedCents,
    unspecifiedCount,
    unspecifiedCents,
    needsReviewCount,
    unmappedCount,
    lines: [...lineMap.values()].sort((a, b) => a.form.localeCompare(b.form) || a.line.localeCompare(b.line)),
    rows,
  };
}

function addLine(map: Map<string, TaxLineTotal>, row: ClassifiedRow, cents: Cents) {
  const line = taxLineById(row.taxLineId);
  const prev = map.get(line.id) ?? {
    id: line.id,
    label: line.label,
    form: line.form,
    line: line.line,
    kind: line.kind,
    cents: 0,
    count: 0,
  };
  prev.cents += cents;
  prev.count += 1;
  map.set(line.id, prev);
}

function csvEscape(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

/** Clean CSV a preparer or spreadsheet can open. Amounts are exact cent strings. */
export function toTaxCsv(summary: TaxSummary): string {
  const headers = [
    "Date",
    "Description",
    "Amount",
    "Signed Amount",
    "Type",
    "Category",
    "Tax Line",
    "Tax Line Label",
    "Treatment",
    "Deductible",
    "Account",
    "Needs Review",
    "Role",
  ];
  const lines = [headers.join(",")];
  for (const row of summary.rows) {
    const cents = amountCentsOf(row.transaction);
    const signed = row.transaction.type === "income" ? cents : -cents;
    const cells = [
      row.transaction.date,
      row.transaction.description,
      formatCents(cents, { symbol: false, grouping: false }),
      formatCents(signed, { symbol: false, grouping: false }),
      row.transaction.type,
      row.categoryName,
      row.taxLineId,
      row.taxLineLabel,
      row.treatment,
      row.deductible ? "yes" : "no",
      row.transaction.account ?? "",
      row.transaction.needsReview ? "yes" : "no",
      row.role,
    ];
    lines.push(cells.map(csvEscape).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function taxSummaryLines(summary: TaxSummary): string[] {
  const range = summary.from || summary.to ? `${summary.from ?? "…"} to ${summary.to ?? "…"}` : "All dates";
  const lines = [
    "Statement Desk — Tax summary",
    range,
    `Transactions: ${summary.count}`,
    `Business income: ${formatCents(summary.businessIncomeCents)}`,
    `Deductible expenses: ${formatCents(summary.deductibleExpenseCents)}`,
    `Net (income minus deductible expenses): ${formatCents(summary.netProfitCents)}`,
    `Personal income: ${formatCents(summary.personalIncomeCents)}`,
    `Personal expenses: ${formatCents(summary.personalExpenseCents)}`,
    `Excluded or non-deductible: ${formatCents(summary.excludedCents)}`,
    `Unspecified personal vs business: ${summary.unspecifiedCount} rows, ${formatCents(summary.unspecifiedCents)}`,
    `Needs review: ${summary.needsReviewCount}`,
    `Unmapped categories: ${summary.unmappedCount}`,
    "",
    "Totals by tax line",
  ];
  if (summary.lines.length === 0) lines.push("No business lines in this range.");
  for (const line of summary.lines) {
    lines.push(`${line.form} ${line.line}  ${line.label}  ${formatCents(line.cents)}  (${line.count})`);
  }
  lines.push("");
  lines.push("Not tax advice. Confirm every line with your preparer before filing.");
  return lines;
}
