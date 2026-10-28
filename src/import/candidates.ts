import { amountCentsOf, numberToCents, type Cents } from "../money";
import type { TransactionType } from "../types";

export type DuplicateSource = "ledger" | "file";

export type TextCandidate = {
  key: string;
  date: string;
  description: string;
  /** Dollar view. Math uses `amountCents` when present. */
  amount: number;
  amountCents?: Cents;
  type: TransactionType;
  confidence: "low" | "medium";
  keep: boolean;
  /** True when this row matches the ledger or an earlier row in the same file. */
  duplicate?: boolean;
  /**
   * `ledger` — same row is already saved (re-import). Left unchecked.
   * `file` — identical row earlier in this file. Kept, so two real swipes are not dropped;
   * the balance check flags a true double-extract.
   */
  duplicateSource?: DuplicateSource;
};

export type DupKeyFields = {
  date: string;
  description: string;
  amount: number;
  amountCents?: Cents;
  type: TransactionType;
};

export function normDesc(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function rowKey(r: DupKeyFields): string {
  const cents =
    typeof r.amountCents === "number" && Number.isInteger(r.amountCents)
      ? Math.abs(r.amountCents)
      : Math.abs(numberToCents(r.amount));
  return `${r.date}|${r.type}|${cents}|${normDesc(r.description)}`;
}

/**
 * Flag ledger duplicates (unchecked) and within-file duplicates (kept, flagged).
 * Preserves a manual keep choice except when a ledger duplicate is found or cleared.
 */
export function markDuplicates(
  candidates: TextCandidate[],
  existing: DupKeyFields[],
): TextCandidate[] {
  const ledger = new Set(existing.map(rowKey));
  const seen = new Set<string>();
  return candidates.map((c) => {
    const key = rowKey(c);
    const inLedger = ledger.has(key);
    const inFile = seen.has(key);
    seen.add(key);
    if (inLedger) {
      return { ...c, duplicate: true, duplicateSource: "ledger" as const, keep: false, confidence: "low" as const };
    }
    if (inFile) {
      return { ...c, duplicate: true, duplicateSource: "file" as const, confidence: "low" as const };
    }
    if (c.duplicate && c.duplicateSource === "ledger") {
      return { ...c, duplicate: false, duplicateSource: undefined, keep: true };
    }
    return { ...c, duplicate: false, duplicateSource: undefined };
  });
}

export function candidateCents(c: Pick<TextCandidate, "amount" | "amountCents">): Cents {
  return amountCentsOf(c);
}
