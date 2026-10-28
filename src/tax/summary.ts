import { calendarDate } from "../import/dates";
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
  excludedInCents: Cents;
  excludedOutCents: Cents;
  unspecifiedCount: number;
  /** Net of unspecified in minus out. */
  unspecifiedCents: Cents;
  unspecifiedInCents: Cents;
  unspecifiedOutCents: Cents;
  rangeError: string | null;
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
  const day = calendarDate(date);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function lineRank(line: string): number {
  const m = /^(\d+)([a-z])?$/i.exec(line.trim());
  if (!m) return 1_000_000;
  const letter = m[2] ? m[2].toLowerCase().charCodeAt(0) - 96 : 0;
  return Number(m[1]) * 100 + letter;
}

/** Money in and money out, keeping a legacy negative amount's sign. */
export function flowOf(tx: Transaction): { inn: Cents; out: Cents } {
  const raw = amountCentsOf(tx);
  if (raw < 0) {
    if (tx.type === "income") return { inn: 0, out: -raw };
    return { inn: -raw, out: 0 };
  }
  if (tx.type === "income") return { inn: raw, out: 0 };
  return { inn: 0, out: raw };
}

/** Signed effect on an income line (positive) or expense line (positive = expense). */
export function lineEffect(tx: Transaction, kind: "income" | "expense" | "contra-income"): Cents {
  const raw = amountCentsOf(tx);
  if (raw < 0) return raw;
  if (kind === "expense") return tx.type === "income" ? -raw : raw;
  if (kind === "contra-income") return -raw;
  return tx.type === "expenditure" ? -raw : raw;
}

/** Business mark requires a tax line so the row is not silently non-deductible. */
export function applyBusinessMark(tx: Transaction, taxLineId: string | null | undefined): Transaction | { error: string } {
  if (!taxLineId || taxLineId === "unmapped") {
    return { error: "Choose a tax line before marking this row business." };
  }
  return { ...tx, taxTreatment: "business", taxLine: taxLineId, needsReview: false, updatedAt: new Date().toISOString() };
}

function categoryName(cat: Category | undefined, id: string): string {
  if (!id) return "Uncategorized";
  return cat?.name ?? id;
}

export function classifyTransaction(tx: Transaction, cats: readonly Category[]): ClassifiedRow {
  const cat = cats.find((c) => c.id === tx.category) ?? cats.find((c) => c.name.toLowerCase() === (tx.category ?? "").toLowerCase());
  const fromRow = tx.taxLine && taxLineById(tx.taxLine).id === tx.taxLine ? tx.taxLine : "";
  const taxLineId = fromRow || (tx.category ? categoryTaxLineId(cat) : "unmapped");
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
  } else if (line.kind === "expense") {
    role = deductibleFlag || Boolean(tx.taxLine) ? "deductible" : "non-deductible";
  } else if (line.kind === "income" || line.kind === "contra-income") {
    role = "business-income";
  } else if (tx.type === "income") {
    role = "business-income";
  } else {
    role = "non-deductible";
  }

  return {
    transaction: tx,
    categoryName: categoryName(cat, tx.category),
    taxLineId,
    taxLineLabel: line.id === "unmapped"
      ? "Unmapped — choose a tax line"
      : `${line.form} line ${line.line} — ${line.label}${line.kind === "contra-income" ? " (subtracted from line 1)" : ""}`,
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
  if (from && to && from > to) {
    const empty = emptySummary(from, to, range.year ?? null);
    empty.rangeError = "The start date is after the end date.";
    return empty;
  }
  const rows = transactions
    .filter((tx) => inDateRange(tx.date, from, to))
    .map((tx) => classifyTransaction(tx, cats))
    .sort((a, b) => a.transaction.date.localeCompare(b.transaction.date) || a.transaction.id.localeCompare(b.transaction.id));

  let businessIncomeCents = 0;
  let deductibleExpenseCents = 0;
  let personalIncomeCents = 0;
  let personalExpenseCents = 0;
  let excludedCents = 0;
  let excludedInCents = 0;
  let excludedOutCents = 0;
  let unspecifiedCount = 0;
  let unspecifiedInCents = 0;
  let unspecifiedOutCents = 0;
  let needsReviewCount = 0;
  let unmappedCount = 0;
  const lineMap = new Map<string, TaxLineTotal>();

  for (const row of rows) {
    if (row.transaction.needsReview) needsReviewCount += 1;
    if (row.taxLineId === "unmapped" && row.role !== "personal" && row.role !== "excluded") unmappedCount += 1;

    const flow = flowOf(row.transaction);
    switch (row.role) {
      case "business-income": {
        const line = taxLineById(row.taxLineId);
        const signed = lineEffect(row.transaction, line.kind === "expense" ? "expense" : line.kind === "contra-income" ? "contra-income" : "income");
        businessIncomeCents += signed;
        addLine(lineMap, row, signed);
        break;
      }
      case "deductible": {
        const signed = lineEffect(row.transaction, "expense");
        deductibleExpenseCents += signed;
        addLine(lineMap, row, signed);
        break;
      }
      case "personal":
        personalIncomeCents += flow.inn;
        personalExpenseCents += flow.out;
        break;
      case "excluded":
      case "non-deductible":
        excludedInCents += flow.inn;
        excludedOutCents += flow.out;
        excludedCents += flow.inn - flow.out;
        break;
      case "unspecified":
        unspecifiedCount += 1;
        unspecifiedInCents += flow.inn;
        unspecifiedOutCents += flow.out;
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
    excludedInCents,
    excludedOutCents,
    unspecifiedCount,
    unspecifiedCents: unspecifiedInCents - unspecifiedOutCents,
    unspecifiedInCents,
    unspecifiedOutCents,
    rangeError: null,
    needsReviewCount,
    unmappedCount,
    lines: [...lineMap.values()].sort((a, b) => lineRank(a.line) - lineRank(b.line) || a.label.localeCompare(b.label)),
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
  let text = v;
  if (/^[=+\-@]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function csvNumber(cents: Cents): string {
  return formatCents(cents, { symbol: false, grouping: false });
}

function emptySummary(from: string | null, to: string | null, year: number | null): TaxSummary {
  return {
    from, to, year, count: 0,
    businessIncomeCents: 0, deductibleExpenseCents: 0, netProfitCents: 0,
    personalIncomeCents: 0, personalExpenseCents: 0,
    excludedCents: 0, excludedInCents: 0, excludedOutCents: 0,
    unspecifiedCount: 0, unspecifiedCents: 0, unspecifiedInCents: 0, unspecifiedOutCents: 0,
    needsReviewCount: 0, unmappedCount: 0, rangeError: null, lines: [], rows: [],
  };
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
    const flow = flowOf(row.transaction);
    const effect = flow.inn - flow.out;
    const cells = [
      row.transaction.date,
      row.transaction.description,
      csvNumber(Math.abs(amountCentsOf(row.transaction))),
      csvNumber(effect),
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

/** Contra-income lines (Schedule C line 2) display as a positive amount that is subtracted from line 1. */
export function presentTaxLine(line: TaxLineTotal): { label: string; cents: Cents } {
  if (line.kind === "contra-income") {
    return { label: `${line.label} (subtracted from line 1)`, cents: Math.abs(line.cents) };
  }
  return { label: line.label, cents: line.cents };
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
    `Excluded in: ${formatCents(summary.excludedInCents)}`,
    `Excluded out: ${formatCents(summary.excludedOutCents)}`,
    `Unspecified in: ${formatCents(summary.unspecifiedInCents)}`,
    `Unspecified out: ${formatCents(summary.unspecifiedOutCents)}`,
    `Unspecified rows: ${summary.unspecifiedCount}`,
    `Needs review: ${summary.needsReviewCount}`,
    `Unmapped categories: ${summary.unmappedCount}`,
    "",
    "Totals by tax line",
  ];
  if (summary.lines.length === 0) lines.push("No business lines in this range.");
  for (const line of summary.lines) {
    const shown = presentTaxLine(line);
    lines.push(`${line.form} ${line.line}  ${shown.label}  ${formatCents(shown.cents)}  (${line.count})`);
  }
  lines.push("");
  lines.push("Not tax advice. Confirm every line with your preparer before filing.");
  return lines;
}
