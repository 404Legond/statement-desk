import { describe, expect, it } from "vitest";
import type { Transaction } from "../src/types";
import {
  toCsv,
  toJsonBackup,
  toPdfSummary,
  toQuickBooksCsv,
  toXlsx,
} from "../src/export/formats";

const sample: Transaction[] = [
  {
    id: "1",
    date: "2026-01-02",
    description: "ACME, Inc payroll",
    amount: 1200,
    type: "income",
    category: "Paycheck",
    needsReview: false,
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  },
  {
    id: "2",
    date: "2026-01-03",
    description: "Coffee",
    amount: 4.5,
    type: "expenditure",
    category: "Food",
    account: "Checking",
    needsReview: true,
    createdAt: "2026-01-03T00:00:00.000Z",
    updatedAt: "2026-01-03T00:00:00.000Z",
  },
];

describe("export formats", () => {
  it("csv includes BOM and escaped commas", () => {
    const csv = toCsv(sample);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"ACME, Inc payroll"');
    expect(csv).toContain("1200.00");
  });

  it("qb csv signs expenditures negative", () => {
    const csv = toQuickBooksCsv(sample);
    expect(csv).toContain("1200.00");
    expect(csv).toContain("-4.50");
  });

  it("json backup wraps transactions", () => {
    const j = JSON.parse(toJsonBackup(sample));
    expect(j.app).toBe("statement-desk");
    expect(j.transactions).toHaveLength(2);
  });

  it("xlsx is a zip with worksheet", () => {
    const bytes = toXlsx(sample);
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("sheet1.xml");
    expect(text).toContain("Coffee");
  });

  it("pdf starts with %PDF", () => {
    const pdf = toPdfSummary(sample);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
    expect(new TextDecoder().decode(pdf)).toContain("Income:");
  });
});
