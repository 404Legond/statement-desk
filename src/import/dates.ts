/** Calendar dates as YYYY-MM-DD. Never parsed through local-timezone Date. */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

export type DateOrder = "mdy" | "dmy";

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
export function parseDateToken(raw: string, order: DateOrder = "mdy"): string | null {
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

  return null;
}

export function detectDateOrder(samples: readonly string[]): { order: DateOrder; conflict: boolean } {
  let mdy = 0;
  let dmy = 0;
  for (const raw of samples) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(raw.trim());
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) dmy += 1;
    else if (b > 12 && a <= 12) mdy += 1;
  }
  if (dmy > 0 && mdy > 0) return { order: "mdy", conflict: true };
  if (dmy > mdy) return { order: "dmy", conflict: false };
  return { order: "mdy", conflict: false };
}

const DATE_TOKEN_RE =
  /\b(\d{4}-\d{2}-\d{2}|\d{4}[/.-]\d{1,2}[/.-]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3,9}[a-z]*[-\s,]+\d{2,4}|[A-Za-z]{3,9}[a-z]*\s+\d{1,2},?\s+\d{4})\b/;

export function findDateToken(line: string): { raw: string; index: number } | null {
  const m = DATE_TOKEN_RE.exec(line);
  if (!m || m.index === undefined) return null;
  return { raw: m[1], index: m.index };
}
