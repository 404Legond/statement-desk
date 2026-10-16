import { describe, expect, it } from "vitest";
import {
  hasRealTransactions,
  isBlankOrphanTransaction,
  isPlaceholderDescription,
  isRealTransaction,
} from "../storage/realData";
import { selectStartupCleanupTargets } from "../storage/db";
import type { Transaction } from "../types";

function tx(partial: Partial<Transaction> & Pick<Transaction, "id" | "description" | "amount">): Transaction {
  return {
    date: "2026-10-15",
    type: "expenditure",
    category: "",
    needsReview: true,
    createdAt: "2026-10-15T00:00:00Z",
    updatedAt: "2026-10-15T00:00:00Z",
    ...partial,
  };
}

describe("placeholder / blank orphan detection", () => {
  it("treats empty and New transaction as placeholders (case-insensitive)", () => {
    expect(isPlaceholderDescription("")).toBe(true);
    expect(isPlaceholderDescription("   ")).toBe(true);
    expect(isPlaceholderDescription("New transaction")).toBe(true);
    expect(isPlaceholderDescription("NEW TRANSACTION")).toBe(true);
    expect(isPlaceholderDescription("new transaction")).toBe(true);
    expect(isPlaceholderDescription("ADJUSTMENT")).toBe(false);
    expect(isPlaceholderDescription("Paycheck")).toBe(false);
  });

  it("flags orphan blanks only when placeholder AND $0/missing", () => {
    expect(isBlankOrphanTransaction({ description: "New transaction", amount: 0 })).toBe(true);
    expect(isBlankOrphanTransaction({ description: "", amount: 0 })).toBe(true);
    expect(isBlankOrphanTransaction({ description: "New transaction", amount: undefined as unknown as number })).toBe(true);
    expect(isBlankOrphanTransaction({ description: "ADJUSTMENT", amount: 0 })).toBe(false);
    expect(isBlankOrphanTransaction({ description: "New transaction", amount: 12.5 })).toBe(false);
    expect(isBlankOrphanTransaction({ description: "", amount: 5 })).toBe(false);
  });

  it("real = non-zero amount OR non-placeholder description", () => {
    expect(isRealTransaction({ description: "ADJUSTMENT", amount: 0 })).toBe(true);
    expect(isRealTransaction({ description: "New transaction", amount: 40 })).toBe(true);
    expect(isRealTransaction({ description: "New transaction", amount: 0 })).toBe(false);
  });

  it("hasRealTransactions ignores orphan blanks", () => {
    const blanks = [
      tx({ id: "1", description: "New transaction", amount: 0 }),
      tx({ id: "2", description: "", amount: 0 }),
    ];
    expect(hasRealTransactions(blanks)).toBe(false);
    expect(hasRealTransactions([...blanks, tx({ id: "3", description: "ADJUSTMENT", amount: 0 })])).toBe(true);
  });
});

describe("startup cleanup target selection", () => {
  it("selects demo rows and orphan blanks, keeps real $0 and filled rows", () => {
    const rows = [
      tx({ id: "demo1", description: "Coffee", amount: 4.5, demo: true }),
      tx({ id: "blank1", description: "New transaction", amount: 0 }),
      tx({ id: "blank2", description: "NEW TRANSACTION", amount: 0 }),
      tx({ id: "blank3", description: "", amount: 0 }),
      tx({ id: "keep0", description: "ADJUSTMENT", amount: 0 }),
      tx({ id: "keep1", description: "Paycheck", amount: 1200, type: "income" }),
      tx({ id: "keep2", description: "New transaction", amount: 25 }),
    ];
    const result = selectStartupCleanupTargets(rows);
    expect(result.demoRemoved).toBe(1);
    expect(result.blanksRemoved).toBe(3);
    expect(result.ids.sort()).toEqual(["blank1", "blank2", "blank3", "demo1"]);
  });
});
