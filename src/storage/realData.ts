import type { Transaction } from "../types";

/** Add-row placeholder copy (and blank) — not a meaningful merchant/memo. */
export function isPlaceholderDescription(description: string | null | undefined): boolean {
  const s = (description ?? "").trim().toLowerCase();
  return s === "" || s === "new transaction";
}

function isZeroOrMissingAmount(amount: number | null | undefined): boolean {
  return amount == null || amount === 0 || Number.isNaN(Number(amount));
}

/**
 * Orphan blank from Add-row / unfinished edits: placeholder description AND $0/missing.
 * Real $0 rows like "ADJUSTMENT" are kept. Empty $0 rows the user just added are
 * still "not real" for the home dashboard, but they are not deleted on startup.
 */
export function isBlankOrphanTransaction(
  t: Pick<Transaction, "description" | "amount">,
): boolean {
  return isPlaceholderDescription(t.description) && isZeroOrMissingAmount(t.amount);
}

/** Legacy "New transaction" stubs from older builds. Empty descriptions are kept. */
export function isLegacyPlaceholderStub(
  t: Pick<Transaction, "description" | "amount">,
): boolean {
  const s = (t.description ?? "").trim().toLowerCase();
  return s === "new transaction" && isZeroOrMissingAmount(t.amount);
}

/** Non-zero amount OR a non-placeholder description counts as real user data. */
export function isRealTransaction(
  t: Pick<Transaction, "description" | "amount">,
): boolean {
  return !isBlankOrphanTransaction(t);
}

export function hasRealTransactions(
  transactions: Pick<Transaction, "description" | "amount">[],
): boolean {
  return transactions.some(isRealTransaction);
}
