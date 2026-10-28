import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { BUSINESS_EXPENSE_CATEGORIES } from "./defaults";
import { buildYearWorkbook } from "../export/yearWorkbook";
import { buildTaxSummary } from "../tax/summary";
import type { Transaction } from "../types";

const EXPECTED = [
  ["Advertising", "schc-8", "8"],
  ["Vehicle / business mileage", "schc-9", "9"],
  ["Insurance and licenses", "schc-15", "15"],
  ["Supplies and materials", "schc-22", "22"],
  ["Phone and internet (business portion)", "schc-25", "25"],
  ["Other business expenses", "schc-27a", "27a"],
] as const;

function tx(catId: string, cents: number): Transaction {
  return {
    id: catId,
    date: "2025-06-15",
    description: catId,
    amount: cents / 100,
    amountCents: cents,
    type: "expenditure",
    category: catId,
    needsReview: false,
    createdAt: "2025-06-15T00:00:00.000Z",
    updatedAt: "2025-06-15T00:00:00.000Z",
  };
}

describe("Schedule C business categories", () => {
  it("maps each built-in name to its Schedule C line and business default", () => {
    expect(BUSINESS_EXPENSE_CATEGORIES.map((cat) => [cat.name, cat.taxLine, cat.kind, cat.defaultTreatment, cat.deductible])).toEqual(
      EXPECTED.map(([name, line]) => [name, line, "expenditure", "business", true]),
    );
  });

  it("shows the categories on the tax summary and in the year workbook", async () => {
    const rows = BUSINESS_EXPENSE_CATEGORIES.map((cat, i) => tx(cat.id, (i + 1) * 1000));
    const summary = buildTaxSummary(rows, BUSINESS_EXPENSE_CATEGORIES, { year: 2025 });
    for (const [name, line] of EXPECTED) {
      const cat = BUSINESS_EXPENSE_CATEGORIES.find((item) => item.name === name)!;
      const classified = summary.rows.find((row) => row.transaction.category === cat.id);
      expect(classified?.taxLineId).toBe(line);
      expect(classified?.treatment).toBe("business");
      expect(classified?.role).toBe("deductible");
    }
    expect(summary.lines.map((line) => line.line).sort()).toEqual(["15", "22", "25", "27a", "8", "9"]);

    const bytes = await buildYearWorkbook(rows, BUSINESS_EXPENSE_CATEGORIES, 2025);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(bytes) as never);
    const text = ["Annual", "Transactions", "Monthly"]
      .map((name) => book.getWorksheet(name)?.getSheetValues().flat(3).join(" "))
      .join("\n");
    for (const [name] of EXPECTED) expect(text).toContain(name);
    expect(text).toContain("Advertising");
    expect(text).toContain("Car and truck expenses");
    expect(text).toContain("Utilities");
  });
});
