import { describe, expect, it } from "vitest";
import { matchRule } from "../categories/rules";
import { DEFAULT_CATEGORIES, DEFAULT_VENDOR_RULES } from "../categories/defaults";
import type { Transaction } from "../types";
import { buildTaxStatementExport, formatTaxStatementPreview, toTaxStatementXlsx } from "./taxExport";
import { resolveTaxLineId } from "./taxLines";
import { availableTaxYears, buildTaxStatement, centsToMoney } from "./taxStatement";

function tx(
  partial: Partial<Transaction> & Pick<Transaction, "id" | "date" | "description" | "amount" | "type">,
): Transaction {
  return {
    category: "",
    needsReview: false,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    ...partial,
  };
}

describe("tax statement", () => {
  it("matches the zero guideline layout", () => {
    const stmt = buildTaxStatement([], 2025);
    const preview = formatTaxStatementPreview(stmt);
    expect(preview).toContain("Income and Expenditure Statement — Tax Year 2025");
    expect(preview).toContain("Income: $0.00");
    expect(preview).toContain("Supplies and materials: $0.00");
    expect(preview).toContain("Vehicle / business mileage: $0.00");
    expect(preview).toContain("Advertising: $0.00");
    expect(preview).toContain("Insurance and licenses: $0.00");
    expect(preview).toContain("Phone and internet (business portion): $0.00");
    expect(preview).toContain("Other business expenses: $0.00");
    expect(preview).toContain("Total expenses: $0.00");
    expect(preview).toContain("Income minus expenses: $0.00");
  });

  it("rolls vendor categories into the right lines and monthly buckets", () => {
    const rows = [
      tx({
        id: "1",
        date: "2025-03-10",
        description: "Client payment",
        amount: 2500,
        type: "income",
        category: "income",
      }),
      tx({
        id: "2",
        date: "2025-03-12",
        description: "HOME DEPOT #1234",
        amount: 86.5,
        type: "expenditure",
        category: "supplies-and-materials",
      }),
      tx({
        id: "3",
        date: "2025-04-02",
        description: "BOOST MOBILE",
        amount: 45,
        type: "expenditure",
        category: "phone-and-internet",
      }),
      tx({
        id: "4",
        date: "2024-12-01",
        description: "Prior year",
        amount: 999,
        type: "expenditure",
        category: "supplies-and-materials",
      }),
    ];
    const stmt = buildTaxStatement(rows, 2025, DEFAULT_CATEGORIES);
    expect(stmt.incomeCents).toBe(250000);
    expect(stmt.lines.find((l) => l.id === "supplies-and-materials")?.cents).toBe(8650);
    expect(stmt.lines.find((l) => l.id === "phone-and-internet")?.cents).toBe(4500);
    expect(stmt.totalExpenseCents).toBe(13150);
    expect(stmt.netCents).toBe(250000 - 13150);
    expect(stmt.monthly.byLine["supplies-and-materials"][2]).toBe(8650); // March
    expect(stmt.monthly.byLine["phone-and-internet"][3]).toBe(4500); // April
    expect(stmt.rowCount).toBe(3);
  });

  it("maps display names and aliases onto tax lines", () => {
    expect(resolveTaxLineId({ type: "income", category: "paycheck" })).toBe("income");
    expect(resolveTaxLineId({ type: "expenditure", category: "Home Depot" })).toBe(
      "other-business-expenses",
    );
    expect(
      resolveTaxLineId(
        { type: "expenditure", category: "supplies-and-materials" },
        new Map([["supplies-and-materials", "Supplies and materials"]]),
      ),
    ).toBe("supplies-and-materials");
    expect(resolveTaxLineId({ type: "expenditure", category: "Transportation" })).toBe(
      "vehicle-business-mileage",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "" })).toBe("other-business-expenses");
  });

  it("vendor rules recognize Home Depot and Boost Mobile", () => {
    const home = matchRule(
      { description: "THE HOME DEPOT 5599", type: "expenditure" },
      DEFAULT_VENDOR_RULES,
      DEFAULT_CATEGORIES,
    );
    expect(home?.category).toBe("supplies-and-materials");
    const boost = matchRule(
      { description: "BOOST MOBILE *PAYMENT", type: "expenditure" },
      DEFAULT_VENDOR_RULES,
      DEFAULT_CATEGORIES,
    );
    expect(boost?.category).toBe("phone-and-internet");
  });

  it("builds a multi-sheet xlsx with Statement + Monthly + Detail", () => {
    const rows = [
      tx({
        id: "a",
        date: "2025-01-05",
        description: "Revenue",
        amount: 100,
        type: "income",
        category: "income",
      }),
    ];
    const bytes = toTaxStatementXlsx(rows, 2025, DEFAULT_CATEGORIES);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("sheet1.xml");
    expect(text).toContain("sheet2.xml");
    expect(text).toContain("sheet3.xml");
    expect(text).toContain("Statement");
    expect(text).toContain("Monthly");
    expect(text).toContain("Detail");
    expect(text).toContain("Income and Expenditure Statement");
    const { filename, statement } = buildTaxStatementExport(rows, 2025, DEFAULT_CATEGORIES);
    expect(filename).toBe("income-expenditure-2025.xlsx");
    expect(statement.incomeCents).toBe(10000);
  });

  it("formats cents without float drift", () => {
    expect(centsToMoney(0)).toBe("0.00");
    expect(centsToMoney(8650)).toBe("86.50");
    expect(centsToMoney(-13150)).toBe("-131.50");
  });

  it("lists available tax years newest first", () => {
    const years = availableTaxYears(
      [
        tx({ id: "1", date: "2024-01-01", description: "a", amount: 1, type: "income" }),
        tx({ id: "2", date: "2025-06-01", description: "b", amount: 1, type: "income" }),
      ],
      2025,
    );
    expect(years[0]).toBe(2025);
    expect(years).toContain(2024);
  });
});
