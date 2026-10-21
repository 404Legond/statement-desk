import type { Category, Transaction } from "../types";
import {
  TAX_EXPENSE_LINE_IDS,
  TAX_LINES,
  resolveTaxLineId,
  type TaxLineId,
} from "./taxLines";

export type TaxStatementLine = {
  id: TaxLineId | "total-expenses" | "net";
  label: string;
  /** Whole cents. */
  cents: number;
};

export type MonthlyTaxMatrix = {
  /** Jan=0 … Dec=11 */
  months: number[];
  /** Line id → 12 monthly cent totals */
  byLine: Record<TaxLineId, number[]>;
  totalExpenses: number[];
  net: number[];
};

export type TaxStatement = {
  taxYear: number;
  title: string;
  lines: TaxStatementLine[];
  incomeCents: number;
  totalExpenseCents: number;
  netCents: number;
  monthly: MonthlyTaxMatrix;
  /** Transactions in the tax year that rolled into the statement. */
  rowCount: number;
  uncategorizedSpendCount: number;
};

function toCents(amount: number): number {
  return Math.round(Math.abs(amount) * 100);
}

function inTaxYear(date: string, year: number): boolean {
  return date.startsWith(`${year}-`);
}

function monthIndex(date: string): number {
  const m = Number(date.slice(5, 7));
  return m >= 1 && m <= 12 ? m - 1 : -1;
}

function emptyMonths(): number[] {
  return Array.from({ length: 12 }, () => 0);
}

function categoryNameMap(cats: Category[] | undefined): Map<string, string> {
  return new Map((cats ?? []).map((c) => [c.id, c.name]));
}

/** Build an Income & Expenditure statement for a calendar tax year. */
export function buildTaxStatement(
  txs: Transaction[],
  taxYear: number,
  categories?: Category[],
): TaxStatement {
  const names = categoryNameMap(categories);
  const byLineCents = Object.fromEntries(TAX_LINES.map((l) => [l.id, 0])) as Record<TaxLineId, number>;
  const monthlyByLine = Object.fromEntries(TAX_LINES.map((l) => [l.id, emptyMonths()])) as Record<
    TaxLineId,
    number[]
  >;
  let rowCount = 0;
  let uncategorizedSpendCount = 0;

  for (const t of txs) {
    if (!inTaxYear(t.date, taxYear)) continue;
    rowCount += 1;
    const lineId = resolveTaxLineId(t, names);
    const cents = toCents(t.amount);
    byLineCents[lineId] += cents;
    const mi = monthIndex(t.date);
    if (mi >= 0) monthlyByLine[lineId][mi] += cents;
    if (t.type === "expenditure" && !(t.category ?? "").trim()) uncategorizedSpendCount += 1;
  }

  const incomeCents = byLineCents.income;
  let totalExpenseCents = 0;
  for (const id of TAX_EXPENSE_LINE_IDS) totalExpenseCents += byLineCents[id];
  const netCents = incomeCents - totalExpenseCents;

  const lines: TaxStatementLine[] = [
    { id: "income", label: "Income", cents: incomeCents },
    ...TAX_EXPENSE_LINE_IDS.map((id) => {
      const def = TAX_LINES.find((l) => l.id === id)!;
      return { id, label: def.label, cents: byLineCents[id] };
    }),
    { id: "total-expenses", label: "Total expenses", cents: totalExpenseCents },
    { id: "net", label: "Income minus expenses", cents: netCents },
  ];

  const totalExpenses = emptyMonths();
  const net = emptyMonths();
  for (let m = 0; m < 12; m++) {
    let spend = 0;
    for (const id of TAX_EXPENSE_LINE_IDS) spend += monthlyByLine[id][m];
    totalExpenses[m] = spend;
    net[m] = monthlyByLine.income[m] - spend;
  }

  return {
    taxYear,
    title: `Income and Expenditure Statement — Tax Year ${taxYear}`,
    lines,
    incomeCents,
    totalExpenseCents,
    netCents,
    monthly: {
      months: Array.from({ length: 12 }, (_, i) => i),
      byLine: monthlyByLine,
      totalExpenses,
      net,
    },
    rowCount,
    uncategorizedSpendCount,
  };
}

export function centsToMoney(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

export function formatTaxMoney(cents: number): string {
  const neg = cents < 0;
  const n = Math.abs(cents) / 100;
  const body = n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${neg ? "-$" : "$"}${body}`;
}

/** Years that appear in the ledger, plus the requested default. */
export function availableTaxYears(txs: Transaction[], fallback = new Date().getFullYear()): number[] {
  const years = new Set<number>([fallback]);
  for (const t of txs) {
    const y = Number(t.date.slice(0, 4));
    if (y >= 2000 && y <= 2100) years.add(y);
  }
  return [...years].sort((a, b) => b - a);
}
