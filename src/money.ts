/**
 * Integer cents. Every sum, comparison, and export goes through this module
 * so binary floats never accumulate (0.1 + 0.2, 1.005, and so on).
 */

export type Cents = number;

export type MoneyToken = {
  /** Signed integer cents. Parentheses and a leading minus are negative. */
  cents: Cents;
  suffix: "cr" | "dr" | null;
};

/**
 * Parse a money token from a string. Half-up rounding on the third decimal.
 * Returns null when the text is not a number. Does not use binary float math.
 */
export function parseMoneyToken(input: string): MoneyToken | null {
  let s = input.trim();
  if (!s || s === "-" || s === "—" || s === "–") return null;

  let negative = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    negative = true;
    s = s.slice(1, -1).trim();
  }

  s = s.replace(/[$£€\s]/g, "").replace(/,/g, "");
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

export function parseToCents(input: string): Cents | null {
  const token = parseMoneyToken(input);
  return token ? token.cents : null;
}

/**
 * Recover cents from a legacy dollar number. `toFixed` yields the decimal the
 * float is closest to; the string parser then rounds half-up to the cent.
 */
export function numberToCents(n: number): Cents {
  if (!Number.isFinite(n)) return 0;
  const negative = n < 0;
  const token = parseMoneyToken(Math.abs(n).toFixed(8));
  const cents = token?.cents ?? 0;
  return negative ? -cents : cents;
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

export function amountCentsOf(t: { amount: number; amountCents?: number }): Cents {
  if (typeof t.amountCents === "number" && Number.isInteger(t.amountCents)) {
    return Math.abs(t.amountCents);
  }
  return Math.abs(numberToCents(t.amount));
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const v of values) total += v;
  return total;
}
