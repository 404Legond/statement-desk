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
  /** Category chosen in review. Wins over the transfer default. */
  categoryId?: string;
  /** Row-level problem the user should see before confirming. */
  issue?: string;
  /** Shown while the row stays checked, for example a possible refund of a same-day charge. */
  note?: string;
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
function oppositeType(type: TransactionType): TransactionType {
  return type === "income" ? "expenditure" : "income";
}

export function markDuplicates(
  candidates: TextCandidate[],
  existing: DupKeyFields[],
  tombstones: readonly string[] = [],
): TextCandidate[] {
  // One count per saved row. An unedited row's importKey equals its fingerprint.
  const sameType = new Map<string, number>();
  const byFingerprint = new Map<string, { income: number; expenditure: number }>();
  const bump = (fp: string, type: TransactionType) => {
    const id = `${fp}|${type}`;
    sameType.set(id, (sameType.get(id) ?? 0) + 1);
    const bucket = byFingerprint.get(fp) ?? { income: 0, expenditure: 0 };
    bucket[type] += 1;
    byFingerprint.set(fp, bucket);
  };
  for (const row of existing) {
    bump(row.importKey || importFingerprint(row), row.type);
  }
  const buried = new Set(tombstones.filter(Boolean));

  const seenInFile = new Map<string, number>();
  const matchedLedger = new Map<string, number>();
  const marked = candidates.map((c) => {
    const fp = c.importKey || importFingerprint(c);
    const id = `${fp}|${c.type}`;
    const left = sameType.get(id) ?? 0;
    if (left > 0) {
      sameType.set(id, left - 1);
      seenInFile.set(id, (seenInFile.get(id) ?? 0) + 1);
      matchedLedger.set(id, (matchedLedger.get(id) ?? 0) + 1);
      return { ...c, importKey: fp, note: undefined, duplicate: true, duplicateSource: "ledger" as const, keep: false, confidence: "low" as const };
    }
    if (buried.has(fp)) {
      return { ...c, importKey: fp, note: undefined, duplicate: true, duplicateSource: "ledger" as const, keep: false, confidence: "low" as const };
    }
    const other = byFingerprint.get(fp)?.[oppositeType(c.type)] ?? 0;
    if (other > 0) {
      seenInFile.set(id, (seenInFile.get(id) ?? 0) + 1);
      return {
        ...c,
        importKey: fp,
        duplicate: false,
        duplicateSource: undefined,
        keep: true,
        note: "possible sign-flipped duplicate",
      };
    }
    const fileSeen = seenInFile.get(id) ?? 0;
    seenInFile.set(id, fileSeen + 1);
    if (fileSeen > 0 && (matchedLedger.get(id) ?? 0) > 0) {
      return {
        ...c,
        importKey: fp,
        duplicate: false,
        duplicateSource: undefined,
        keep: true,
        note: "likely repeat purchase",
      };
    }
    if (fileSeen > 0) {
      return { ...c, importKey: fp, note: undefined, duplicate: true, duplicateSource: "file" as const, confidence: "low" as const };
    }
    if (c.duplicate && c.duplicateSource === "ledger") {
      return { ...c, importKey: fp, note: undefined, duplicate: false, duplicateSource: undefined, keep: true };
    }
    return { ...c, importKey: fp, duplicate: false, duplicateSource: undefined };
  });

  const typesInFile = new Map<string, Set<TransactionType>>();
  for (const row of marked) {
    const fp = row.importKey;
    if (!fp) continue;
    const set = typesInFile.get(fp) ?? new Set();
    set.add(row.type);
    typesInFile.set(fp, set);
  }
  return marked.map((row) => {
    if (!row.keep || row.duplicate || row.note === "likely repeat purchase") return row;
    const fp = row.importKey;
    if (fp && typesInFile.get(fp)?.has(oppositeType(row.type))) {
      return { ...row, duplicate: false, duplicateSource: undefined, keep: true, note: "possible sign-flipped duplicate" };
    }
    return row;
  });
}

export function candidateCents(c: Pick<TextCandidate, "amount" | "amountCents">): Cents {
  return signedCentsOf(c);
}
