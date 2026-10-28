/**
 * Integer cents. Every sum, comparison, and export goes through this module
 * so binary floats never accumulate (0.1 + 0.2, 1.005, and so on).
 */

export type Cents = number;

export type DecimalStyle = "dot" | "comma";

export type MoneyToken = {
  /** Signed integer cents. Parentheses and a leading minus are negative. */
  cents: Cents;
  suffix: "cr" | "dr" | null;
};

export type CentsRead = { cents: Cents; unreadable: boolean };

/** Which separator is the decimal mark in this file. Dot is the US default. */
export function detectDecimalStyle(samples: readonly string[]): DecimalStyle {
  let comma = 0;
  let dot = 0;
  for (const raw of samples) {
    const s = raw.trim().replace(/[$£€]/g, "").replace(/\b(usd|eur|gbp|cad)\b/gi, "").trim();
    if (!s) continue;
    if (/\d\.\d{3},\d{1,2}$/.test(s) || /^-?\d+,\d{1,2}$/.test(s)) comma += 1;
    if (/\d,\d{3}\.\d{1,2}$/.test(s) || /^-?\d+\.\d{1,2}$/.test(s)) dot += 1;
  }
  return comma > dot ? "comma" : "dot";
}

/**
 * Parse a money token from a string. Half-up rounding on the third decimal.
 * Returns null when the text is not a number. Does not use binary float math.
 */
export function parseMoneyToken(input: string, style: DecimalStyle = "dot"): MoneyToken | null {
  let s = input.trim();
  if (!s || s === "-" || s === "—" || s === "–") return null;

  let negative = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    negative = true;
    s = s.slice(1, -1).trim();
  }

  s = s.replace(/\b(usd|eur|gbp|cad)\b/gi, "").replace(/[$£€\s]/g, "").trim();
  if (style === "comma") s = s.replace(/\./g, "").replace(/,/g, ".");
  else s = s.replace(/,/g, "");
  if (!s) return null;

  let suffix: "cr" | "dr" | null = null;
  const suf = /^(.*?)(cr|dr)$/i.exec(s);
  if (suf && suf[1]) {
    suffix = suf[2].toLowerCase() === "cr" ? "cr" : "dr";
    s = suf[1];
  }

  if (s.startsWith("+")) s = s.slice(1);
  else if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  }
  if (s.endsWith(".")) s = s.slice(0, -1);
  if (!s || s === ".") return null;
  if (!/^(\d+)?(\.\d+)?$/.test(s)) return null;

  const [wholeRaw, fracRaw = ""] = s.split(".");
  if (!wholeRaw && !fracRaw) return null;
  const whole = wholeRaw ? Number(wholeRaw) : 0;
  if (!Number.isSafeInteger(whole)) return null;

  const digits = fracRaw;
  const head = Number((digits + "00").slice(0, 2));
  const roundDigit = digits.length > 2 ? Number(digits[2]) : 0;
  let frac = head + (roundDigit >= 5 ? 1 : 0);
  const centsAbs = whole * 100 + frac;
  if (!Number.isSafeInteger(centsAbs)) return null;
  const cents = negative ? -centsAbs : centsAbs;
  return { cents, suffix };
}

export function parseToCents(input: string, style: DecimalStyle = "dot"): Cents | null {
  const token = parseMoneyToken(input, style);
  return token ? token.cents : null;
}

/**
 * Recover cents from a legacy dollar number. `toFixed` yields the decimal the
 * float is closest to; the string parser then rounds half-up to the cent.
 */
/** Null when the number is not a finite cent amount (for example 1e21). */
export function numberToCents(n: number): Cents | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  if (Math.abs(n) > 9e13) return null;
  const negative = n < 0;
  const token = parseMoneyToken(Math.abs(n).toFixed(8));
  if (!token || !Number.isSafeInteger(token.cents)) return null;
  return negative ? -token.cents : token.cents;
}

/**
 * Read cents from a stored row. String amounts are parsed. Unreadable values
 * come back as 0 with `unreadable` so callers can flag the row instead of
 * silently treating them as zero.
 */
export function readCents(t: { amount?: unknown; amountCents?: unknown }): CentsRead {
  if (typeof t.amountCents === "number") {
    if (!Number.isInteger(t.amountCents) || !Number.isSafeInteger(t.amountCents)) {
      return { cents: 0, unreadable: true };
    }
    return { cents: t.amountCents, unreadable: false };
  }
  if (typeof t.amountCents === "string" && t.amountCents.trim()) {
    const parsed = parseToCents(t.amountCents);
    return parsed === null ? { cents: 0, unreadable: true } : { cents: parsed, unreadable: false };
  }
  if (typeof t.amount === "string" && t.amount.trim()) {
    const parsed = parseToCents(t.amount);
    return parsed === null ? { cents: 0, unreadable: true } : { cents: parsed, unreadable: false };
  }
  if (typeof t.amount === "number") {
    const parsed = numberToCents(t.amount);
    return parsed === null ? { cents: 0, unreadable: true } : { cents: parsed, unreadable: false };
  }
  if (t.amount == null && t.amountCents == null) return { cents: 0, unreadable: false };
  return { cents: 0, unreadable: true };
}

/** Dollar view for callers that still hold a number. Math stays in cents. */
export function centsToNumber(cents: Cents): number {
  return cents / 100;
}

export function formatCents(cents: Cents, opts: { symbol?: boolean; grouping?: boolean } = {}): string {
  const withSymbol = opts.symbol !== false;
  const grouping = opts.grouping !== false;
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const whole = grouping ? String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ",") : String(dollars);
  const body = `${whole}.${String(rem).padStart(2, "0")}`;
  if (!withSymbol) return negative ? `-${body}` : body;
  return negative ? `-$${body}` : `$${body}`;
}

/** Signed cents. A legacy negative value is preserved, not turned into a positive. */
export function amountCentsOf(t: { amount?: unknown; amountCents?: unknown }): Cents {
  return readCents(t).cents;
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/**
 * True when the entire cell is a money amount (`-12.03`, `$1,234.56`, `12.03-`).
 * Reference numbers and check numbers without a decimal are not amounts.
 */
export function isNumericAmountText(raw: string): boolean {
  const t = raw.trim().replace(/\s+/g, "");
  if (!t || /[A-Za-z]/.test(t)) return false;
  return /^-?\$?\(?\d{1,3}(?:,\d{3})*\.\d{2}\)?$/.test(t) || /^-?\d+\.\d{2}-?$/.test(t);
}
