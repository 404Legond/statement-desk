import type { Transaction } from "../types";
import { createRow } from "./engine";

/** Demo rows shown on first run so the ledger never opens empty. Tagged account "Sample" so they are easy to bulk-delete. */
const RAW: [Transaction["type"], string, string, string, number, boolean?][] = [
  ["income", "2026-09-01", "ACME CORP PAYROLL", "Paycheck", 2840.12],
  ["income", "2026-09-05", "ZELLE FROM J. RIVERA", "Transfers", 150],
  ["income", "2026-09-12", "AMAZON REFUND", "Refund", 42.99],
  ["income", "2026-09-15", "ACME CORP PAYROLL", "Paycheck", 2840.12],
  ["income", "2026-09-22", "MOBILE DEPOSIT 0922", "", 300, true],
  ["income", "2026-09-30", "INTEREST PAYMENT", "Deposit", 1.84],
  ["expenditure", "2026-09-01", "OAKWOOD APARTMENTS RENT", "Rent", 1650],
  ["expenditure", "2026-09-03", "TRADER JOE'S #552", "Groceries", 87.43],
  ["expenditure", "2026-09-04", "NETFLIX.COM", "Subscriptions", 15.49],
  ["expenditure", "2026-09-07", "SHELL OIL 5741", "Transportation", 48.2],
  ["expenditure", "2026-09-09", "CON EDISON", "Utilities", 112.67],
  ["expenditure", "2026-09-11", "CHIPOTLE 1209", "Food", 13.85],
  ["expenditure", "2026-09-14", "POS 0914 UNKNOWN MERCH", "", 64, true],
  ["expenditure", "2026-09-18", "TARGET T-1123", "Shopping", 56.31],
  ["expenditure", "2026-09-20", "MONTHLY SERVICE FEE", "Fees", 12],
  ["expenditure", "2026-09-26", "AMC THEATRES", "Entertainment", 31.5],
];

export function sampleTransactions(): Transaction[] {
  return RAW.map(([type, date, description, category, amount, review]) =>
    createRow(type, { date, description, category, amount, account: "Sample", needsReview: !!review }),
  );
}
