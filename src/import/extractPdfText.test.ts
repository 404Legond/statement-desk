import { describe, expect, it } from "vitest";
import { candidatesFromText, markDuplicates, type TextCandidate } from "./extractPdfText";

describe("candidatesFromText", () => {
  it("finds date + amount lines without inventing extras", () => {
    const text = [
      "ACME BANK STATEMENT",
      "01/15/2025 GROCERY MART 45.67",
      "01/16/2025 PAYROLL DEPOSIT 1,250.00",
      "Balance forward",
      "garbage line without money",
    ].join("\n");
    const rows = candidatesFromText(text);
    expect(rows.length).toBe(2);
    expect(rows[0].date).toBe("2025-01-15");
    expect(rows[0].amount).toBe(45.67);
    expect(rows[0].type).toBe("expenditure");
    expect(rows[1].amount).toBe(1250);
    expect(rows[1].type).toBe("income");
  });

  it("returns empty when no date+amount pairs", () => {
    expect(candidatesFromText("hello world\nno money here")).toEqual([]);
  });
});

describe("markDuplicates", () => {
  const base: TextCandidate = {
    key: "pdf-1",
    date: "2025-01-15",
    description: "GROCERY MART",
    amount: 45.67,
    type: "expenditure",
    category: "gen-exp",
    confidence: "medium",
    keep: true,
  };

  it("unchecks and flags candidates that match existing ledger rows", () => {
    const out = markDuplicates(
      [base, { ...base, key: "pdf-2", description: "NEW CAFE", amount: 12 }],
      [{ date: "2025-01-15", description: "grocery mart", amount: 45.67, type: "expenditure" }],
    );
    expect(out[0].duplicate).toBe(true);
    expect(out[0].keep).toBe(false);
    expect(out[1].duplicate).toBe(false);
    expect(out[1].keep).toBe(true);
  });
});

describe("markDuplicates re-check after edit", () => {
  const existing = [
    { date: "2026-01-05", amount: 12.5, type: "expenditure" as const, description: "Coffee Shop" },
  ];
  const base = {
    key: "k",
    date: "2026-01-05",
    description: "Coffee Shop",
    type: "expenditure" as const,
    category: "gen-exp",
    confidence: "medium" as const,
    keep: true,
  };

  it("an amount edit that creates a dup unchecks the row", () => {
    const [r] = markDuplicates([{ ...base, amount: 12.5 }], existing as never);
    expect(r.duplicate).toBe(true);
    expect(r.keep).toBe(false);
  });

  it("an amount edit away from a dup clears the flag", () => {
    const [r] = markDuplicates([{ ...base, amount: 13 }], existing as never);
    expect(r.duplicate).toBe(false);
  });

  it("a date edit that creates a dup unchecks the row", () => {
    const [r] = markDuplicates([{ ...base, amount: 12.5, date: "2026-01-05" }], existing as never);
    expect(r.duplicate).toBe(true);
    expect(r.keep).toBe(false);
  });

  it("a date edit away from a dup clears the flag", () => {
    const [r] = markDuplicates([{ ...base, amount: 12.5, date: "2026-01-06" }], existing as never);
    expect(r.duplicate).toBe(false);
  });
});
