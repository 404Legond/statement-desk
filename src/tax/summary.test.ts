import { describe, expect, it } from "vitest";
import type { Category, Transaction } from "../types";
import { buildTaxSummary, toTaxCsv } from "./summary";

const cats: Category[] = [
  { id: "subscriptions", name: "Subscriptions", kind: "expenditure", taxLine: "schc-18", defaultTreatment: "business", deductible: true },
  { id: "paycheck", name: "Paycheck", kind: "income", taxLine: "w2-wages", defaultTreatment: "personal", deductible: false },
  { id: "transfers", name: "Transfers", kind: "either", taxLine: "transfer", defaultTreatment: "personal", deductible: false },
  { id: "groceries", name: "Groceries", kind: "expenditure", taxLine: "personal", defaultTreatment: "personal", deductible: false },
];

function tx(partial: Partial<Transaction> & Pick<Transaction, "id" | "type" | "amountCents" | "category">): Transaction {
  return {
    date: "2025-06-01",
    description: partial.id,
    amount: (partial.amountCents ?? 0) / 100,
    needsReview: false,
    createdAt: "2025-06-01T00:00:00.000Z",
    updatedAt: "2025-06-01T00:00:00.000Z",
    ...partial,
  };
}

describe("tax summary", () => {
  const rows = [
    tx({ id: "pay", type: "income", amountCents: 200000, category: "paycheck", description: "ACME PAYROLL" }),
    tx({ id: "net", type: "expenditure", amountCents: 1599, category: "subscriptions", description: "NETFLIX", taxTreatment: "business" }),
    tx({ id: "groc", type: "expenditure", amountCents: 8000, category: "groceries", description: "MARKET" }),
    tx({ id: "xfer", type: "expenditure", amountCents: 5000, category: "transfers", description: "TRANSFER TO SAVINGS" }),
    tx({ id: "unk", type: "expenditure", amountCents: 250, category: "", description: "MYSTERY", date: "2024-12-31" }),
  ];

  it("keeps personal wages and transfers out of the Schedule C net", () => {
    const summary = buildTaxSummary(rows, cats, { year: 2025 });
    expect(summary.count).toBe(4);
    expect(summary.businessIncomeCents).toBe(0);
    expect(summary.deductibleExpenseCents).toBe(1599);
    expect(summary.netProfitCents).toBe(-1599);
    expect(summary.personalIncomeCents).toBe(200000);
    expect(summary.personalExpenseCents).toBe(8000);
    expect(summary.excludedOutCents).toBe(5000);
    expect(summary.excludedCents).toBe(-5000);
    expect(summary.lines.map((l) => l.id)).toEqual(["schc-18"]);
  });

  it("writes a preparer CSV with exact cent strings", () => {
    const csv = toTaxCsv(buildTaxSummary(rows, cats, { year: 2025 }));
    expect(csv.startsWith("\uFEFFDate,Description,Amount")).toBe(true);
    expect(csv).toContain("15.99");
    expect(csv).toContain("-15.99");
    expect(csv).toContain("schc-18");
    expect(csv).not.toContain("MYSTERY");
  });
});
