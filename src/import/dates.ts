/** Calendar dates as YYYY-MM-DD. Never parsed through local-timezone Date. */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

export type DateOrder = "mdy" | "dmy";

/** First 10 characters when they are a real calendar day, so a timestamp stays in its year. */
export function calendarDate(raw: string): string {
  if (typeof raw !== "string") return "";
  const day = raw.trim().slice(0, 10);
  return isValidIsoDate(day) ? day : raw.trim();
}

export function isValidIsoDate(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Local calendar day, not UTC (which rolls forward in the evening in the US). */
export function localIsoDate(d = new Date()): string {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${day}`;
}

function expandYear(y: number): number {
  if (y >= 100) return y;
  return y >= 70 ? 1900 + y : 2000 + y;
}

function fromParts(year: number, month: number, day: number): string | null {
  const y = expandYear(year);
  if (y < 1900 || y > 2200) return null;
  const iso = `${String(y).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isValidIsoDate(iso) ? iso : null;
}

/**
 * Parse one date token. `order` is the file-level preference for ambiguous
 * numeric dates (both parts ≤ 12). Impossible months fall through to the other order.
 */
export type DateContext = {
  order?: DateOrder;
  /** Year to use when the token has no year (MM/DD). */
  year?: number | null;
  periodStart?: string | null;
  periodEnd?: string | null;
};

/** Year for a month-only token, including a Dec/Jan statement that crosses New Year. */
export function yearForMonth(month: number, ctx: DateContext = {}): number | null {
  const start = ctx.periodStart ?? null;
  const end = ctx.periodEnd ?? null;
  if (start && end && isValidIsoDate(start) && isValidIsoDate(end)) {
    const sm = Number(start.slice(5, 7));
    const em = Number(end.slice(5, 7));
    const sy = Number(start.slice(0, 4));
    const ey = Number(end.slice(0, 4));
    if (sy !== ey) {
      if (month >= sm) return sy;
      if (month <= em) return ey;
    }
    return ey;
  }
  if (ctx.year && ctx.year >= 1900 && ctx.year <= 2200) return ctx.year;
  if (end && isValidIsoDate(end)) return Number(end.slice(0, 4));
  if (start && isValidIsoDate(start)) return Number(start.slice(0, 4));
  return null;
}

export function parseDateToken(raw: string, order: DateOrder = "mdy", ctx: DateContext = {}): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (isValidIsoDate(s)) return s;

  let m = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/.exec(s);
  if (m) return fromParts(Number(m[1]), Number(m[2]), Number(m[3]));

  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    const preferred = order === "mdy" ? fromParts(y, a, b) : fromParts(y, b, a);
    if (preferred) return preferred;
    return order === "mdy" ? fromParts(y, b, a) : fromParts(y, a, b);
  }

  m = /^(\d{1,2})[-\s]([A-Za-z]{3,9})[a-z]*[-\s,]+(\d{2,4})$/.exec(s);
  if (m) {
    const mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (!mo) return null;
    return fromParts(Number(m[3]), mo, Number(m[1]));
  }

  m = /^([A-Za-z]{3,9})[a-z]*\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
    if (!mo) return null;
    return fromParts(Number(m[3]), mo, Number(m[2]));
  }

  m = /^(\d{1,2})[/.-](\d{1,2})$/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const month = order === "mdy" ? a : b;
    const day = order === "mdy" ? b : a;
    const year = yearForMonth(month, ctx);
    if (!year) return null;
    return fromParts(year, month, day);
  }

  return null;
}

/** `16.00` and `8.68` are money, not dates. A dotted calendar date has two dots (`31.01.2025`). */
function isDecimalAmountToken(raw: string): boolean {
  return /^\d{1,3}(?:,\d{3})*\.\d{2}$/.test(raw.trim());
}

function isDottedPhoneFragment(line: string, index: number, raw: string): boolean {
  if (!raw.includes(".")) return false;
  let start = index;
  let end = index + raw.length;
  while (start > 0 && /[\d.]/.test(line[start - 1] ?? "")) start -= 1;
  while (end < line.length && /[\d.]/.test(line[end] ?? "")) end += 1;
  const run = line.slice(start, end);
  return (run.match(/\./g) ?? []).length >= 3 || /1\.888/.test(run);
}

export function detectDateOrder(samples: readonly string[]): { order: DateOrder; conflict: boolean; ambiguous: boolean } {
  let mdy = 0;
  let dmy = 0;
  let numeric = 0;
  for (const raw of samples) {
    if (isDecimalAmountToken(raw)) continue;
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(raw.trim())
      ?? /^(\d{1,2})[/.-](\d{1,2})$/.exec(raw.trim());
    if (!m) continue;
    numeric += 1;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 31 || b > 31) continue;
    if (a > 12 && b <= 12) dmy += 1;
    else if (b > 12 && a <= 12) mdy += 1;
  }
  if (dmy > 0 && mdy > 0) return { order: "mdy", conflict: true, ambiguous: true };
  if (dmy > mdy) return { order: "dmy", conflict: false, ambiguous: false };
  return { order: "mdy", conflict: false, ambiguous: numeric > 0 && mdy === 0 && dmy === 0 };
}

/** First and last year-bearing dates. Used as the statement period for MM/DD lines. */
export function inferStatementPeriod(text: string): { start: string | null; end: string | null; year: number | null } {
  const found: string[] = [];
  const re = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b/g;
  for (const m of text.matchAll(re)) {
    const iso = parseDateToken(m[1] ?? "", "mdy");
    if (iso) found.push(iso);
  }
  if (!found.length) return { start: null, end: null, year: null };
  const sorted = [...found].sort();
  return { start: sorted[0] ?? null, end: sorted[sorted.length - 1] ?? null, year: Number((sorted[sorted.length - 1] ?? "").slice(0, 4)) || null };
}

const DATE_TOKEN_RE =
  /\b(\d{4}-\d{2}-\d{2}|\d{4}[/.-]\d{1,2}[/.-]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}[/.-]\d{1,2}(?![/.-]\d)|\d{1,2}[-\s][A-Za-z]{3,9}[a-z]*[-\s,]+\d{2,4}|[A-Za-z]{3,9}[a-z]*\s+\d{1,2},?\s+\d{4})\b/;

export function findDateToken(line: string): { raw: string; index: number } | null {
  const re = new RegExp(DATE_TOKEN_RE.source, "g");
  for (const m of line.matchAll(re)) {
    const raw = m[1] ?? "";
    const index = m.index ?? 0;
    if (!raw || isDecimalAmountToken(raw) || isDottedPhoneFragment(line, index, raw)) continue;
    return { raw, index };
  }
  return null;
}
