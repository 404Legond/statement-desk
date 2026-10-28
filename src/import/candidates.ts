import { amountCentsOf, type Cents } from "../money";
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
  /** True when this row matches the ledger, a tombstone, or an earlier row in this file. */
  duplicate?: boolean;
  /**
   * `ledger` — already saved, or deleted and tombstoned. Left unchecked.
   * `file` — identical row earlier in this file. Kept, so two real swipes are not dropped.
   */
  duplicateSource?: DuplicateSource;
  account?: string;
  /** Stable id of the statement line. Edits in the ledger do not change it. */
  importKey?: string;
  /** Card payment / transfer. Not income. */
  transfer?: boolean;
  /** Row-level problem the user should see before confirming. */
  issue?: string;
};

export type DupKeyFields = {
  date: string;
  description: string;
  amount: number;
  amountCents?: Cents;
  type: TransactionType;
  account?: string;
  importKey?: string;
};

export function normDesc(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function signedCentsOf(r: { amount?: unknown; amountCents?: number }): Cents {
  if (typeof r.amountCents === "number" && Number.isInteger(r.amountCents)) return r.amountCents;
  return amountCentsOf(r);
}

/** Account + date + absolute cents + description. Type is not included so a flip still matches. */
export function importFingerprint(r: {
  account?: string;
  date: string;
  description: string;
  amount?: unknown;
  amountCents?: number;
}): string {
  const cents = Math.abs(signedCentsOf(r));
  const account = (r.account ?? "").trim().toLowerCase();
  return `${account}|${r.date}|${cents}|${normDesc(r.description)}`;
}

/**
 * Ledger duplicates are unchecked, one per saved (or tombstoned) copy.
 * A repeated purchase beyond that count is kept. Within-file copies past the
 * ledger count are flagged and kept.
 */
export function markDuplicates(
  candidates: TextCandidate[],
  existing: DupKeyFields[],
  tombstones: readonly string[] = [],
): TextCandidate[] {
  const counts = new Map<string, number>();
  const add = (key: string | undefined) => {
    if (!key) return;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  for (const row of existing) {
    add(row.importKey);
    add(importFingerprint(row));
  }
  for (const key of tombstones) add(key);

  const seenInFile = new Map<string, number>();
  return candidates.map((c) => {
    const key = c.importKey || importFingerprint(c);
    const left = counts.get(key) ?? 0;
    if (left > 0) {
      counts.set(key, left - 1);
      seenInFile.set(key, (seenInFile.get(key) ?? 0) + 1);
      return { ...c, importKey: key, duplicate: true, duplicateSource: "ledger" as const, keep: false, confidence: "low" as const };
    }
    const fileSeen = seenInFile.get(key) ?? 0;
    seenInFile.set(key, fileSeen + 1);
    if (fileSeen > 0) {
      return { ...c, importKey: key, duplicate: true, duplicateSource: "file" as const, confidence: "low" as const };
    }
    if (c.duplicate && c.duplicateSource === "ledger") {
      return { ...c, importKey: key, duplicate: false, duplicateSource: undefined, keep: true };
    }
    return { ...c, importKey: key, duplicate: false, duplicateSource: undefined };
  });
}

export function candidateCents(c: Pick<TextCandidate, "amount" | "amountCents">): Cents {
  return signedCentsOf(c);
}
