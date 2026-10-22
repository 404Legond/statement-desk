import { describe, expect, it } from "vitest";
import { matchRule } from "../categories/rules";
import { DEFAULT_CATEGORIES, DEFAULT_VENDOR_RULES } from "../categories/defaults";
import type { Transaction } from "../types";
import { buildTaxStatementExport, formatTaxStatementPreview, toTaxStatementXlsx } from "./taxExport";
import { resolveTaxLineId } from "./taxLines";
import {
  availableTaxYears,
  buildTaxStatement,
  centsToMoney,
  pickDefaultTaxYear,
  scaleMonthsToTotal,
  taxYearRowCounts,
} from "./taxStatement";
import { parseMoneyToCents } from "./worksheet";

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
  it("matches the guideline layout including intermittent and discretionary", () => {
    const stmt = buildTaxStatement([], 2025);
    const preview = formatTaxStatementPreview(stmt);
    expect(preview).toContain("Income and Expenditure Statement");
    expect(preview).toContain("Tax Year 2025");
    expect(preview).toContain("INCOME");
    expect(preview).toContain("EXPENSES");
    expect(preview).toContain("Income: $0.00");
    expect(preview).toContain("Supplies and materials: $0.00");
    expect(preview).toContain("Intermittent expenses: $0.00");
    expect(preview).toContain("Discretionary expenses: $0.00");
    expect(preview).toContain("Total expenses: $0.00");
    expect(preview).toContain("Income minus expenses: $0.00");
  });

  it("rolls vendor categories and applies amount overrides", () => {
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
    ];
    const stmt = buildTaxStatement(rows, 2025, {
      categories: DEFAULT_CATEGORIES,
      overrides: { "supplies-and-materials": 10000 },
    });
    expect(stmt.incomeCents).toBe(250000);
    expect(stmt.lines.find((l) => l.id === "supplies-and-materials")?.cents).toBe(10000);
    expect(stmt.lines.find((l) => l.id === "supplies-and-materials")?.edited).toBe(true);
    expect(stmt.lines.find((l) => l.id === "phone-and-internet")?.cents).toBe(4500);
    expect(stmt.totalExpenseCents).toBe(14500);
  });

  it("supports custom expense lines on the worksheet", () => {
    const stmt = buildTaxStatement([], 2025, {
      extraLines: [
        {
          id: "travel",
          label: "Travel",
          kind: "expense",
          aliases: ["travel"],
        },
      ],
      overrides: { travel: 25000 },
    });
    expect(stmt.lines.some((l) => l.id === "travel" && l.cents === 25000)).toBe(true);
    expect(stmt.totalExpenseCents).toBe(25000);
  });

  it("maps display names and aliases onto tax lines", () => {
    expect(resolveTaxLineId({ type: "income", category: "paycheck" })).toBe("income");
    expect(resolveTaxLineId({ type: "expenditure", category: "Transportation" })).toBe(
      "vehicle-business-mileage",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "Intermittent" })).toBe(
      "intermittent-expenses",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "discretionary" })).toBe(
      "discretionary-expenses",
    );
  });

  it("vendor rules recognize Home Depot and Boost Mobile", () => {
    const home = matchRule(
      { description: "THE HOME DEPOT 5599", type: "expenditure" },
      DEFAULT_VENDOR_RULES,
      DEFAULT_CATEGORIES,
    );
    expect(home?.category).toBe("supplies-and-materials");
    expect(resolveTaxLineId({ type: "expenditure", category: "supplies-and-materials" })).toBe(
      "supplies-and-materials",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "vehicle-business-mileage" })).toBe(
      "vehicle-business-mileage",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "advertising" })).toBe("advertising");
    expect(resolveTaxLineId({ type: "expenditure", category: "insurance-and-licenses" })).toBe(
      "insurance-and-licenses",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "phone-and-internet" })).toBe(
      "phone-and-internet",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "gen-exp" })).toBe("other-business-expenses");
    expect(resolveTaxLineId({ type: "expenditure", category: "sub" })).toBe("other-business-expenses");
    expect(resolveTaxLineId({ type: "expenditure", category: "fees" })).toBe("other-business-expenses");
    const boost = matchRule(
      { description: "BOOST MOBILE *PAYMENT", type: "expenditure" },
      DEFAULT_VENDOR_RULES,
      DEFAULT_CATEGORIES,
    );
    expect(boost?.category).toBe("phone-and-internet");
  });

  it("builds a multi-sheet xlsx with edited amounts", () => {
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
    const bytes = toTaxStatementXlsx(rows, 2025, DEFAULT_CATEGORIES, {
      overrides: { income: 15000 },
    });
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("sheet1.xml");
    expect(text).toContain("styles.xml");
    expect(text).toContain("INCOME");
    expect(text).toContain("EXPENSES");
    expect(text).toContain("Edited");
    expect(text).toContain("#,##0.00");
    expect(text).toContain("numFmtId=\"164\"");
    const { filename, statement } = buildTaxStatementExport(rows, 2025, DEFAULT_CATEGORIES, {
      overrides: { income: 15000 },
    });
    expect(filename).toBe("income-expenditure-2025.xlsx");
    expect(statement.incomeCents).toBe(15000);
  });

  it("scales months to an override total", () => {
    expect(scaleMonthsToTotal([100, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0], 50)).toEqual([
      25, 0, 25, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(scaleMonthsToTotal(Array(12).fill(0), 500)[11]).toBe(500);
  });

  it("parses money drafts to cents", () => {
    expect(parseMoneyToCents("86.50")).toBe(8650);
    expect(parseMoneyToCents("$1,200.00")).toBe(120000);
    expect(parseMoneyToCents("nope")).toBeNull();
  });

  it("formats cents without float drift", () => {
    expect(centsToMoney(0)).toBe("0.00");
    expect(centsToMoney(8650)).toBe("86.50");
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

  it("does not inject an empty fallback year when ledger years exist", () => {
    const years = availableTaxYears(
      [tx({ id: "1", date: "2026-02-01", description: "a", amount: 1, type: "income" })],
      2025,
    );
    expect(years).toEqual([2026]);
  });

  it("uses fallback only when the ledger is empty", () => {
    expect(availableTaxYears([], 2025)).toEqual([2025]);
  });

  it("counts rows per tax year and picks the busiest year", () => {
    const rows = [
      tx({ id: "1", date: "2025-01-01", description: "a", amount: 1, type: "income" }),
      tx({ id: "2", date: "2026-03-01", description: "b", amount: 1, type: "income" }),
      tx({ id: "3", date: "2026-04-01", description: "c", amount: 1, type: "expenditure" }),
      tx({ id: "4", date: "2026-05-01", description: "d", amount: 1, type: "expenditure" }),
    ];
    const counts = taxYearRowCounts(rows);
    expect(counts.get(2025)).toBe(1);
    expect(counts.get(2026)).toBe(3);
    expect(pickDefaultTaxYear(rows, 2025)).toBe(2026);
    expect(pickDefaultTaxYear([], 2025)).toBe(2025);
  });

  it("rolls up only the selected tax year so an empty year stays at zero", () => {
    const rows = [
      tx({
        id: "1",
        date: "2026-06-15",
        description: "Job payment",
        amount: 1000,
        type: "income",
        category: "income",
      }),
      tx({
        id: "2",
        date: "2026-06-16",
        description: "HOME DEPOT",
        amount: 50,
        type: "expenditure",
        category: "supplies-and-materials",
      }),
    ];
    const empty2025 = buildTaxStatement(rows, 2025, { categories: DEFAULT_CATEGORIES });
    expect(empty2025.rowCount).toBe(0);
    expect(empty2025.incomeCents).toBe(0);
    expect(empty2025.totalExpenseCents).toBe(0);

    const filled2026 = buildTaxStatement(rows, 2026, { categories: DEFAULT_CATEGORIES });
    expect(filled2026.rowCount).toBe(2);
    expect(filled2026.incomeCents).toBe(100000);
    expect(filled2026.totalExpenseCents).toBe(5000);
  });
});
