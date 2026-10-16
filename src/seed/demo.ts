import type { Transaction } from "../types";

type Seed = [string, string, number, Transaction["type"], string, string, boolean?];

const ROWS: Seed[] = [
  ["2026-10-01", "ACME CORP PAYROLL PPD", 2450.0, "income", "Paycheck", "Checking ··4417"],
  ["2026-10-03", "ZELLE FROM J SMITH", 80.0, "income", "Deposit", "Checking ··4417"],
  ["2026-10-05", "AMZN MKTP REFUND 113-55", 24.99, "income", "Needs review", "Checking ··4417", true],
  ["2026-10-08", "INTEREST CREDIT", 1.12, "income", "Deposit", "Savings ··0932"],
  ["2026-10-10", "TRANSFER FROM SAVINGS", 300.0, "income", "Transfers", "Checking ··4417"],
  ["2026-10-12", "MOBILE DEPOSIT CHK 1043", 165.5, "income", "Deposit", "Checking ··4417"],
  ["2026-10-15", "ACME CORP PAYROLL PPD", 2450.0, "income", "Paycheck", "Checking ··4417"],
  ["2026-10-18", "VENMO CASHOUT", 42.0, "income", "Needs review", "Checking ··4417", true],
  ["2026-10-02", "MCDONALD'S #4821", 12.47, "expenditure", "Food", "Visa ··2290"],
  ["2026-10-02", "NETFLIX.COM", 15.99, "expenditure", "Subscriptions", "Visa ··2290"],
  ["2026-10-04", "PG&E UTILITY WEB PMT", 142.08, "expenditure", "Utilities", "Checking ··4417"],
  ["2026-10-06", "POS DEBIT ****9182", 63.2, "expenditure", "Needs review", "Checking ··4417", true],
  ["2026-10-07", "RENT ACH OAKVIEW PROP", 1850.0, "expenditure", "Rent", "Checking ··4417"],
  ["2026-10-09", "TRADER JOE'S #552", 87.34, "expenditure", "Groceries", "Visa ··2290"],
  ["2026-10-11", "SHELL OIL 57442", 48.1, "expenditure", "Transportation", "Visa ··2290"],
  ["2026-10-13", "SPOTIFY USA", 11.99, "expenditure", "Subscriptions", "Visa ··2290"],
  ["2026-10-14", "MONTHLY SERVICE FEE", 12.0, "expenditure", "Fees", "Checking ··4417"],
  ["2026-10-16", "TARGET T-1187", 54.63, "expenditure", "Shopping", "Visa ··2290"],
];

/** Spread sample rows over Jul–Oct so the monthly chart has history. */
function spreadMonth(iso: string, i: number): string {
  const back = i % 4;
  const m = Number(iso.slice(5, 7)) - back;
  return `${iso.slice(0, 5)}${String(m).padStart(2, "0")}${iso.slice(7)}`;
}

export function buildDemoTransactions(now = new Date().toISOString()): Transaction[] {
  return ROWS.map(([rawDate, description, amount, type, category, account, review], i) => ({
    id: `demo-${String(i + 1).padStart(2, "0")}`,
    date: spreadMonth(rawDate, i),
    description,
    amount,
    type,
    category,
    account,
    needsReview: Boolean(review),
    demo: true,
    createdAt: now,
    updatedAt: now,
  }));
}
