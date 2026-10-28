import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import {
  buildPdfSummaryLines,
  categoryLabel,
  spendByTaxCategory,
  toCsv,
  toQuickBooksCsv,
  toXlsx,
} from "./formats";

function tx(
  partial: Partial<Transaction> & Pick<Transaction, "id" | "date" | "description" | "amount" | "type">,
): Transaction {
  return {
    category: "",
    needsReview: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

describe("ledger export formats", () => {
  const rows = [
    tx({
      id: "1",
      date: "2026-03-01",
      description: "SHELL",
      amount: 40,
      type: "expenditure",
      category: "vehicle-business-mileage",
    }),
    tx({
      id: "2",
      date: "2026-03-02",
      description: "META ADS",
      amount: 100,
      type: "expenditure",
      category: "advertising",
    }),
    tx({
      id: "3",
      date: "2026-03-03",
      description: "GEICO",
      amount: 80,
      type: "expenditure",
      category: "insurance-and-licenses",
    }),
    tx({
      id: "4",
      date: "2026-03-04",
      description: "VERIZON",
      amount: 50,
      type: "expenditure",
      category: "phone-and-internet",
    }),
    tx({
      id: "5",
      date: "2026-03-05",
      description: "Client",
      amount: 500,
      type: "income",
      category: "income",
    }),
  ];

  it("CSV and XLSX keep readable category labels (no collapse)", () => {
    expect(categoryLabel("vehicle-business-mileage")).toBe("Vehicle / business mileage");
    const csv = toCsv(rows);
    expect(csv).toContain("Category");
    expect(csv).toContain("Vehicle / business mileage");
    expect(csv).toContain("Advertising");
    const xlsx = toXlsx(rows);
    const text = new TextDecoder().decode(xlsx);
    expect(text).toContain("By category");
    expect(text).toContain("EXPENSES");
    expect(text).toContain("Vehicle / business mileage");
    expect(text).toContain("Advertising");
    expect(text).toContain("Insurance and licenses");
    expect(text).toContain("Phone and internet (business portion)");
    expect(text).toContain("Total expenses");
    expect(text).toContain("Ledger");
  });

  it("spendByTaxCategory lists guideline lines before any total helper", () => {
    const cats = spendByTaxCategory(rows);
    expect(cats.map((c) => c.label)).toEqual([
      "Supplies and materials",
      "Vehicle / business mileage",
      "Advertising",
      "Insurance and licenses",
      "Phone and internet (business portion)",
      "Intermittent expenses",
      "Discretionary expenses",
      "Other business expenses",
    ]);
    expect(cats.find((c) => c.id === "vehicle-business-mileage")?.amount).toBe(40);
    expect(cats.find((c) => c.id === "advertising")?.amount).toBe(100);
    expect(cats.find((c) => c.id === "insurance-and-licenses")?.amount).toBe(80);
    expect(cats.find((c) => c.id === "phone-and-internet")?.amount).toBe(50);
  });

  it("QuickBooks CSV omits Category by design", () => {
    expect(toQuickBooksCsv(rows)).not.toContain("Category");
  });

  it("PDF summary lists tax categories before the expenditures total", () => {
    const lines = buildPdfSummaryLines(rows, "2026-03-10");
    const joined = lines.join("\n");
    expect(joined).toContain("Expenditures by category");
    expect(joined).toContain("Vehicle / business mileage: 40.00");
    expect(joined).toContain("Advertising: 100.00");
    expect(joined).toContain("Insurance and licenses: 80.00");
    expect(joined).toContain("Phone and internet (business portion): 50.00");
    expect(joined).toContain("Expenditures total: 270.00");

    const catIdx = lines.findIndex((l) => l === "Expenditures by category");
    const vehicleIdx = lines.findIndex((l) => l.includes("Vehicle / business mileage"));
    const totalIdx = lines.findIndex((l) => l.startsWith("Expenditures total:"));
    expect(catIdx).toBeGreaterThan(-1);
    expect(vehicleIdx).toBeGreaterThan(catIdx);
    expect(totalIdx).toBeGreaterThan(vehicleIdx);

    // Transaction dump keeps a readable category tag (may be truncated for width).
    expect(joined).toMatch(/\[Vehicle \/ business m/);
    expect(joined).toMatch(/\[Advertising\]/);
  });
});
