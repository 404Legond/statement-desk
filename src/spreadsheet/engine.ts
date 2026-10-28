import { isValidIsoDate, localIsoDate } from "../import/dates";
import { amountCentsOf, centsToNumber, formatCents, numberToCents, parseToCents } from "../money";
import type { Transaction, TransactionType } from "../types";

/** Pure, immutable ledger operations. UI and storage call these; nothing here touches I/O. */

export type EditableField = "date" | "description" | "category" | "amount" | "account";
export type SortKey = "date" | "amount" | "description" | "manual";
export type SortDir = "asc" | "desc";

export type Filter = {
  search?: string; // matches description, category, account (case-insensitive)
  dateFrom?: string;
  dateTo?: string;
  category?: string;
  account?: string;
  needsReview?: boolean;
};

export type Totals = {
  income: number;
  expenditure: number;
  net: number;
  incomeCents: number;
  expenditureCents: number;
  netCents: number;
};

const now = () => new Date().toISOString();
let seq = 0;
export const newId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `t-${Date.now()}-${++seq}`);

/** Parse a user-typed amount ("$1,234.50", "(12)", "-3") into a positive dollar amount, or null if invalid. */
export function parseAmount(input: string): number | null {
  const cents = parseToCents(input);
  if (cents === null) return null;
  return centsToNumber(Math.abs(cents));
}

export function isValidDate(s: string): boolean {
  return isValidIsoDate(s.trim());
}

export function createRow(type: TransactionType, init: Partial<Transaction> = {}): Transaction {
  const t = now();
  const explicit = typeof init.amountCents === "number" && Number.isInteger(init.amountCents)
    ? init.amountCents
    : numberToCents(typeof init.amount === "number" ? init.amount : 0);
  const cents = Math.abs(explicit ?? 0);
  return {
    id: newId(),
    date: localIsoDate(),
    description: "",
    category: "",
    needsReview: false,
    createdAt: t,
    updatedAt: t,
    ...init,
    type,
    amountCents: cents,
    amount: centsToNumber(cents),
  };
}

/** Set one field from raw text. Returns the same array if the value is invalid or unchanged. */
export function updateCell(rows: Transaction[], id: string, field: EditableField, raw: string): Transaction[] {
  let value: string | number = raw;
  let amountCents: number | undefined;
  if (field === "amount") {
    const cents = parseToCents(raw);
    if (cents === null) return rows;
    amountCents = Math.abs(cents);
    value = centsToNumber(amountCents);
  } else if (field === "date") {
    if (!isValidDate(raw.trim())) return rows;
    value = raw.trim();
  }
  let changed = false;
  const out = rows.map((r) => {
    if (r.id !== id || (field !== "amount" && r[field] === value) || (field === "amount" && r.amount === value && r.amountCents === amountCents)) return r;
    changed = true;
    return field === "amount"
      ? { ...r, amount: value as number, amountCents, updatedAt: now() }
      : { ...r, [field]: value, updatedAt: now() };
  });
  return changed ? out : rows;
}

export function addRow(rows: Transaction[], row: Transaction, afterId?: string): Transaction[] {
  if (!afterId) return [...rows, row];
  const i = rows.findIndex((r) => r.id === afterId);
  return i < 0 ? [...rows, row] : [...rows.slice(0, i + 1), row, ...rows.slice(i + 1)];
}

export function deleteRows(rows: Transaction[], ids: Iterable<string>): Transaction[] {
  const set = new Set(ids);
  return set.size ? rows.filter((r) => !set.has(r.id)) : rows;
}

/** Move rows to the other column (income <-> expenditure). */
export function setType(rows: Transaction[], ids: Iterable<string>, type: TransactionType): Transaction[] {
  return bulkUpdate(rows, ids, { type });
}

/** Reorder within the same column: swap with the nearest neighbour of the same type. */
export function moveRow(rows: Transaction[], id: string, dir: -1 | 1): Transaction[] {
  const i = rows.findIndex((r) => r.id === id);
  if (i < 0) return rows;
  let j = i + dir;
  while (j >= 0 && j < rows.length && rows[j].type !== rows[i].type) j += dir;
  if (j < 0 || j >= rows.length) return rows;
  const out = rows.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export type BulkPatch = Partial<Pick<Transaction, "category" | "account" | "type" | "needsReview">>;

export function bulkUpdate(rows: Transaction[], ids: Iterable<string>, patch: BulkPatch): Transaction[] {
  const set = new Set(ids);
  if (!set.size) return rows;
  const t = now();
  return rows.map((r) => (set.has(r.id) ? { ...r, ...patch, updatedAt: t } : r));
}

/** Amount search hits both 1234.50 and 1,234.50. */
export function matchesSearch(row: Pick<Transaction, "description" | "merchant" | "category" | "account" | "amount" | "amountCents">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const plain = formatCents(amountCentsOf(row), { symbol: false, grouping: false }).toLowerCase();
  const grouped = formatCents(amountCentsOf(row), { symbol: false, grouping: true }).toLowerCase();
  const flat = q.replace(/[$,]/g, "");
  return [row.description, row.merchant ?? "", row.category, row.account ?? "", plain, grouped].some((value) => value.toLowerCase().includes(q))
    || plain.replace(/[$,]/g, "").includes(flat);
}

export function applyFilter(rows: Transaction[], f: Filter = {}): Transaction[] {
  const q = f.search?.trim().toLowerCase();
  return rows.filter((r) => {
    if (q && !matchesSearch(r, q)) return false;
    if (f.dateFrom && r.date < f.dateFrom) return false;
    if (f.dateTo && r.date > f.dateTo) return false;
    if (f.category && r.category !== f.category) return false;
    if (f.account && (r.account ?? "") !== f.account) return false;
    if (f.needsReview !== undefined && r.needsReview !== f.needsReview) return false;
    return true;
  });
}

/** Stable sort; "manual" keeps stored order. */
export function sortRows(rows: Transaction[], key: SortKey = "manual", dir: SortDir = "asc"): Transaction[] {
  if (key === "manual") return rows;
  const m = dir === "asc" ? 1 : -1;
  return rows
    .map((r, i) => [r, i] as const)
    .sort(([a, ai], [b, bi]) => {
      const c =
        key === "amount" ? amountCentsOf(a) - amountCentsOf(b) : a[key].localeCompare(b[key]);
      return c !== 0 ? c * m : ai - bi;
    })
    .map(([r]) => r);
}

/** Totals from integer cents. Dollar fields are only a view of those cents. */
export function totals(rows: Transaction[]): Totals {
  let inc = 0, exp = 0;
  for (const r of rows) {
    const c = amountCentsOf(r);
    if (r.type === "income") inc += c; else exp += c;
  }
  return {
    incomeCents: inc,
    expenditureCents: exp,
    netCents: inc - exp,
    income: centsToNumber(inc),
    expenditure: centsToNumber(exp),
    net: centsToNumber(inc - exp),
  };
}

export function view(rows: Transaction[], type: TransactionType, f: Filter, key: SortKey, dir: SortDir) {
  return sortRows(applyFilter(rows.filter((r) => r.type === type), f), key, dir);
}
