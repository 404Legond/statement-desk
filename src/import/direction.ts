import type { TransactionType } from "../types";

/**
 * Spend checked before income so "CREDIT CARD PAYMENT" is not treated as a credit.
 * "DEPOSIT FEE" matches fee first and stays a spend.
 */
const SPEND_PATTERNS = [
  /\bcredit\s*cards?\b/i,
  /\bcard\s*payment\b/i,
  /\bpayment\s+to\b/i,
  /\b(purchase|purchases|pos|debit|withdrawal|withdraw|atm|fee|service charge|check\s*card)\b/i,
];

const INCOME_PATTERNS = [
  /\b(payroll|salary|paycheck|direct\s*dep(?:osit)?)\b/i,
  /\brefunds?\b/i,
  /\binterest\b/i,
  /\bach\s*credit\b/i,
  /\bwire\s*in\b/i,
  /\bpayment\s*-?\s*thank\s*you\b/i,
  /\bdeposit\b/i,
];

export type SignConvention = "debit-negative" | "credit-negative";

export function isStrongSpend(description: string): boolean {
  return SPEND_PATTERNS.some((re) => re.test(description));
}

export function isStrongIncome(description: string): boolean {
  if (isStrongSpend(description)) return false;
  return INCOME_PATTERNS.some((re) => re.test(description));
}

/**
 * `magnitude` — PDF and debit/credit columns. An unsigned amount is spend
 * unless the description (or a CR suffix) says otherwise. A minus is spend.
 * `signed` — one Amount column. The sign plus the detected convention decides;
 * description keywords do not override an explicit sign.
 */
export function inferType(args: {
  description: string;
  signedCents: number;
  suffix?: "cr" | "dr" | null;
  mode: "magnitude" | "signed";
  convention?: SignConvention;
}): TransactionType {
  if (args.suffix === "dr") return "expenditure";
  if (args.suffix === "cr") return "income";

  if (args.mode === "magnitude") {
    if (isStrongSpend(args.description)) return "expenditure";
    if (isStrongIncome(args.description)) return "income";
    // Unsigned PDF lines are a magnitude. A minus is a debit, not a credit.
    return "expenditure";
  }

  const convention = args.convention ?? "debit-negative";
  if (args.signedCents < 0) return convention === "debit-negative" ? "expenditure" : "income";
  if (args.signedCents > 0) return convention === "debit-negative" ? "income" : "expenditure";
  return "expenditure";
}

/** Which sign convention the keyword evidence supports. Ties stay debit-negative (checking / QBO). */
export function detectSignConvention(
  rows: readonly { description: string; signedCents: number }[],
): SignConvention {
  let debitNeg = 0;
  let creditNeg = 0;
  for (const row of rows) {
    if (row.signedCents === 0) continue;
    const spend = isStrongSpend(row.description);
    const income = isStrongIncome(row.description);
    if (spend === income) continue;
    const negative = row.signedCents < 0;
    if (negative && spend) debitNeg += 1;
    if (negative && income) creditNeg += 1;
    if (!negative && income) debitNeg += 1;
    if (!negative && spend) creditNeg += 1;
  }
  return creditNeg > debitNeg ? "credit-negative" : "debit-negative";
}
