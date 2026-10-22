import type { Category, Transaction } from "../types";
import {
  BUILTIN_TAX_LINES,
  expenseLineIds,
  mergeTaxLines,
  resolveTaxLineId,
  type TaxLineDef,
} from "./taxLines";

export type TaxStatementLine = {
  id: string;
  label: string;
  /** Reported whole cents (ledger rollup, then override if set). */
  cents: number;
  /** Ledger-computed cents before override. */
  ledgerCents: number;
  /** True when the amount was manually edited on the worksheet. */
  edited: boolean;
  kind: "income" | "expense" | "total" | "net";
};

export type MonthlyTaxMatrix = {
  months: number[];
  byLine: Record<string, number[]>;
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
  rowCount: number;
  uncategorizedSpendCount: number;
  /** Line defs used for this build (builtin + custom). */
  lineDefs: TaxLineDef[];
};

export type BuildTaxOpts = {
  categories?: Category[];
  /** Extra expense lines added on the worksheet. */
  extraLines?: TaxLineDef[];
  /** Absolute reported cents keyed by line id. */
  overrides?: Record<string, number>;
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

/** Scale monthly buckets so they sum to `target` cents. */
export function scaleMonthsToTotal(months: number[], target: number): number[] {
  const sum = months.reduce((a, b) => a + b, 0);
  if (target === 0) return emptyMonths();
  if (sum === 0) {
    const out = emptyMonths();
    out[11] = target;
    return out;
  }
  const scaled = months.map((c) => Math.round((c * target) / sum));
  const drift = target - scaled.reduce((a, b) => a + b, 0);
  scaled[11] += drift;
  return scaled;
}

/** Build an Income & Expenditure statement for a calendar tax year. */
export function buildTaxStatement(
  txs: Transaction[],
  taxYear: number,
  categoriesOrOpts?: Category[] | BuildTaxOpts,
  maybeOpts?: BuildTaxOpts,
): TaxStatement {
  const opts: BuildTaxOpts = Array.isArray(categoriesOrOpts)
    ? { ...(maybeOpts ?? {}), categories: categoriesOrOpts }
    : (categoriesOrOpts ?? {});
  const categories = opts.categories;
  const lineDefs = mergeTaxLines(opts.extraLines);
  const expenseIds = expenseLineIds(lineDefs);
  const names = categoryNameMap(categories);
  const overrides = opts.overrides ?? {};

  const byLineCents = Object.fromEntries(lineDefs.map((l) => [l.id, 0])) as Record<string, number>;
  const monthlyByLine = Object.fromEntries(lineDefs.map((l) => [l.id, emptyMonths()])) as Record<
    string,
    number[]
  >;
  let rowCount = 0;
  let uncategorizedSpendCount = 0;

  for (const t of txs) {
    if (!inTaxYear(t.date, taxYear)) continue;
    rowCount += 1;
    const lineId = resolveTaxLineId(t, names, lineDefs);
    const cents = toCents(t.amount);
    if (byLineCents[lineId] === undefined) {
      byLineCents[lineId] = 0;
      monthlyByLine[lineId] = emptyMonths();
    }
    byLineCents[lineId] += cents;
    const mi = monthIndex(t.date);
    if (mi >= 0) monthlyByLine[lineId][mi] += cents;
    if (t.type === "expenditure" && !(t.category ?? "").trim()) uncategorizedSpendCount += 1;
  }

  const reported: Record<string, number> = {};
  const monthlyReported: Record<string, number[]> = {};
  for (const def of lineDefs) {
    const ledger = byLineCents[def.id] ?? 0;
    const hasOverride = Object.prototype.hasOwnProperty.call(overrides, def.id);
    const cents = hasOverride ? overrides[def.id]! : ledger;
    reported[def.id] = cents;
    monthlyReported[def.id] = hasOverride
      ? scaleMonthsToTotal(monthlyByLine[def.id] ?? emptyMonths(), cents)
      : (monthlyByLine[def.id] ?? emptyMonths());
  }

  const incomeCents = reported.income ?? 0;
  let totalExpenseCents = 0;
  for (const id of expenseIds) totalExpenseCents += reported[id] ?? 0;
  const netCents = incomeCents - totalExpenseCents;

  const lines: TaxStatementLine[] = [
    {
      id: "income",
      label: "Income",
      cents: incomeCents,
      ledgerCents: byLineCents.income ?? 0,
      edited: Object.prototype.hasOwnProperty.call(overrides, "income"),
      kind: "income",
    },
    ...expenseIds.map((id) => {
      const def = lineDefs.find((l) => l.id === id)!;
      return {
        id,
        label: def.label,
        cents: reported[id] ?? 0,
        ledgerCents: byLineCents[id] ?? 0,
        edited: Object.prototype.hasOwnProperty.call(overrides, id),
        kind: "expense" as const,
      };
    }),
    {
      id: "total-expenses",
      label: "Total expenses",
      cents: totalExpenseCents,
      ledgerCents: totalExpenseCents,
      edited: false,
      kind: "total",
    },
    {
      id: "net",
      label: "Income minus expenses",
      cents: netCents,
      ledgerCents: netCents,
      edited: false,
      kind: "net",
    },
  ];

  const totalExpenses = emptyMonths();
  const net = emptyMonths();
  for (let m = 0; m < 12; m++) {
    let spend = 0;
    for (const id of expenseIds) spend += monthlyReported[id]?.[m] ?? 0;
    totalExpenses[m] = spend;
    net[m] = (monthlyReported.income?.[m] ?? 0) - spend;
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
      byLine: monthlyReported,
      totalExpenses,
      net,
    },
    rowCount,
    uncategorizedSpendCount,
    lineDefs,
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

export function availableTaxYears(txs: Transaction[], fallback = new Date().getFullYear()): number[] {
  const years = new Set<number>();
  for (const t of txs) {
    const y = Number(t.date.slice(0, 4));
    if (y >= 2000 && y <= 2100) years.add(y);
  }
  if (years.size === 0) years.add(fallback);
  return [...years].sort((a, b) => b - a);
}

/** Count ledger rows per calendar year (YYYY). */
export function taxYearRowCounts(txs: Transaction[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const t of txs) {
    const y = Number(t.date.slice(0, 4));
    if (y < 2000 || y > 2100) continue;
    counts.set(y, (counts.get(y) ?? 0) + 1);
  }
  return counts;
}

/**
 * Prefer the year with the most ledger activity so Export isn’t stuck on an
 * empty tax year (e.g. 2025 selected while imports are dated 2026).
 */
export function pickDefaultTaxYear(
  txs: Transaction[],
  fallback = new Date().getFullYear(),
): number {
  const counts = taxYearRowCounts(txs);
  if (counts.size === 0) return fallback;
  let best = fallback;
  let bestN = -1;
  for (const [y, n] of counts) {
    if (n > bestN || (n === bestN && y > best)) {
      best = y;
      bestN = n;
    }
  }
  return best;
}

export { BUILTIN_TAX_LINES };
