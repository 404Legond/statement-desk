import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { addRule, applyRules } from "../categories/rules";
import { parseBankCsv } from "../import/csv";
import { markDuplicates } from "../import/candidates";
import { buildTaxSummary, toTaxCsv } from "../tax/summary";
import * as db from "../storage/db";
import type { Transaction } from "../types";

const STATEMENT = [
  "Date,Description,Debit,Credit",
  "01/01/2025,Beginning balance,,",
  "03/04/2025,NETFLIX.COM,15.99,",
  "03/03/2025,ACME PAYROLL,,2500.00",
  "03/04/2025,NETFLIX.COM,15.99,",
  "03/04/2025,GROCERY MART,42.10,",
  "12/31/2025,Ending balance,,",
].join("\n");

describe("import → categorize → tax summary → export", () => {
  it("keeps cent-exact totals from a bank CSV through the ledger and a preparer file", async () => {
    await db.eraseAllData();
    const parsed = parseBankCsv(STATEMENT);
    expect(parsed.errors).toEqual([]);
    const marked = markDuplicates(parsed.candidates, []);
    expect(marked.filter((c) => c.duplicateSource === "file")).toHaveLength(1);
    const kept = marked.filter((c) => c.keep);
    expect(kept).toHaveLength(4);

    const now = "2025-03-04T00:00:00.000Z";
    let rows: Transaction[] = kept.map((c, i) => ({
      id: `row-${i}`,
      date: c.date,
      description: c.description,
      amount: c.amount,
      amountCents: c.amountCents,
      type: c.type,
      category: "",
      account: "Checking",
      needsReview: true,
      createdAt: now,
      updatedAt: now,
    }));

    const cats = await db.listCategories();
    const rules = addRule([], cats, "netflix", "subscriptions");
    const suggested = applyRules(rows, rules, cats);
    const byId = new Map(suggested.map((t) => [t.id, t]));
    rows = rows.map((t) => byId.get(t.id) ?? t);
    rows = rows.map((t) => {
      if (t.description.includes("PAYROLL")) return { ...t, category: "paycheck", needsReview: false, taxTreatment: "personal" as const };
      if (t.category === "subscriptions") return { ...t, taxTreatment: "business" as const, taxLine: "schc-18", deductible: true };
      return t;
    });
    expect(rows.filter((t) => t.category === "subscriptions")).toHaveLength(2);
    expect(rows.find((t) => t.description.startsWith("GROCERY"))?.category).toBe("");

    await db.upsertTransactions(rows, "Imported checking.csv");
    const stored = await db.listTransactions();
    expect(stored).toHaveLength(4);
    const netflix = stored.find((t) => t.description.startsWith("NETFLIX"));
    expect(netflix?.amountCents).toBe(1599);

    const summary = buildTaxSummary(stored, cats, { year: 2025 });
    expect(summary.deductibleExpenseCents).toBe(1599 * 2);
    expect(summary.personalIncomeCents).toBe(250000);
    expect(summary.unspecifiedCount).toBe(1);
    expect(summary.netProfitCents).toBe(-3198);

    const csv = toTaxCsv(summary);
    expect(csv).toContain("15.99");
    expect(csv).toContain("2500.00");
    expect(csv).toContain("Subscriptions");
    expect((csv.match(/15\.99/g) ?? []).length).toBeGreaterThanOrEqual(2);

    const backup = await db.exportBackupData();
    expect(backup.transactions).toHaveLength(4);
    expect(backup.audit?.some((a) => a.action === "import")).toBe(true);
    await db.importBackupData(backup);
    expect(await db.listTransactions()).toHaveLength(4);
  });
});