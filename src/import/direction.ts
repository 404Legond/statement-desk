import type { TransactionType } from "../types";

/**
 * Spend is checked before income so "CREDIT CARD PAYMENT" is not a credit.
 * "DEPOSIT FEE" matches fee first and stays a spend.
 */
const SPEND_PATTERNS = [
  /\bcredit\s*cards?\b/i,
  /\bcard\s*payment\b/i,
  /\bpayment\s+to\b/i,
  /\b(purchase|purchases|pos|withdrawal|withdraw|atm|fee|service charge|check\s*card)\b/i,
  /\bdebit\b/i,
];

const INCOME_PATTERNS = [
  /\b(payroll|salary|paycheck|direct\s*dep(?:osit)?)\b/i,
  /\brefunds?\b/i,
  /\binterest\b/i,
  /\bach\s*credit\b/i,
  /\bwire\s*in\b/i,
  /\bzelle\s+from\b/i,
  /\bonline\s+transfer\s+from\b/i,
  /\btransfer\s+from\b/i,
  /\bstripe\s+transfer\b/i,
  /\bdeposit\b/i,
  /\bach\b/i,
];

/** Card payments are transfers, not income and not a deductible expense. */
const CARD_PAYMENT = /\b(autopay|auto[\s-]*pay|automatic\s+payment|payment\s+received|thank\s+you|online\s+payment|payment\s*[-–—]\s*thank)\b/i;

export type SignConvention = "debit-negative" | "credit-negative";

export type ConventionGuess = {
  convention: SignConvention;
  /** True when keyword evidence does not clearly pick a convention. */
  uncertain: boolean;
  /** Credit-card / liability file: charges increase the balance owed. */
  liability: boolean;
};

export function isCardPayment(description: string): boolean {
  return CARD_PAYMENT.test(description);
}

export function isStrongSpend(description: string): boolean {
  if (isCardPayment(description)) return false;
  return SPEND_PATTERNS.some((re) => re.test(description));
}

export function isStrongIncome(description: string): boolean {
  if (isStrongSpend(description) || isCardPayment(description)) return false;
  return INCOME_PATTERNS.some((re) => re.test(description));
}

export function inferType(args: {
  description: string;
  signedCents: number;
  suffix?: "cr" | "dr" | null;
  mode: "magnitude" | "signed";
  convention?: SignConvention;
}): TransactionType {
  if (isCardPayment(args.description)) return "expenditure";
  if (args.suffix === "dr") return "expenditure";
  if (args.suffix === "cr") return "income";

  if (args.mode === "magnitude") {
    if (isStrongSpend(args.description)) return "expenditure";
    if (isStrongIncome(args.description)) return "income";
    if (args.signedCents < 0) return "expenditure";
    return "expenditure";
  }

  const convention = args.convention ?? "debit-negative";
  if (args.signedCents < 0) return convention === "debit-negative" ? "expenditure" : "income";
  if (args.signedCents > 0) return convention === "debit-negative" ? "income" : "expenditure";
  return "expenditure";
}

/**
 * Checking files: negative is spend. Card files: negative is a payment (income
 * on the liability) unless the wording is an autopay, which is a transfer.
 * A tie, or no keyword hits on a mixed-sign file, is uncertain.
 */
export function detectSignConvention(
  rows: readonly { description: string; signedCents: number }[],
): ConventionGuess {
  let debitNeg = 0;
  let creditNeg = 0;
  let cardPayments = 0;
  let scored = 0;
  for (const row of rows) {
    if (row.signedCents === 0) continue;
    if (isCardPayment(row.description)) {
      cardPayments += 1;
      if (row.signedCents < 0) creditNeg += 2;
      else debitNeg += 1;
      scored += 1;
      continue;
    }
    const spend = isStrongSpend(row.description);
    const income = isStrongIncome(row.description);
    if (spend === income) continue;
    scored += 1;
    const negative = row.signedCents < 0;
    if (negative && spend) debitNeg += 1;
    if (negative && income) creditNeg += 1;
    if (!negative && income) debitNeg += 1;
    if (!negative && spend) creditNeg += 1;
  }
  const convention: SignConvention = creditNeg > debitNeg ? "credit-negative" : "debit-negative";
  const anyNegative = rows.some((row) => row.signedCents < 0);
  const uncertain = anyNegative && (scored === 0 || debitNeg === creditNeg);
  const liability = convention === "credit-negative" || cardPayments > 0;
  return { convention, uncertain, liability };
}
