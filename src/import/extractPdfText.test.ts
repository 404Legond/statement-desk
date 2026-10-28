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

  it("ignores balance lines and uses the first amount when a running balance is present", () => {
    const rows = candidatesFromText(
      [
        "Beginning balance 01/01/2025 1,000.00",
        "01/15/2025 GROCERY MART 45.67 1,200.33",
        "01/20/2025 CREDIT CARD PAYMENT 25.00",
        "Ending balance 01/31/2025 929.66",
      ].join("\n"),
    );
    expect(rows.map((r) => r.description)).toEqual(["GROCERY MART", "CREDIT CARD PAYMENT"]);
    expect(rows[0].amountCents).toBe(4567);
    expect(rows[0].type).toBe("expenditure");
    expect(rows[1].type).toBe("expenditure");
  });

  it("rejects impossible dates and reads day-first when the file proves it", () => {
    expect(candidatesFromText("31/02/2025 NOPE 10.00")).toEqual([]);
    const rows = candidatesFromText("31/01/2025 PAYROLL DEPOSIT 10.00\n15/01/2025 COFFEE 4.00");
    expect(rows[0].date).toBe("2025-01-31");
    expect(rows[0].type).toBe("income");
    expect(rows[1].date).toBe("2025-01-15");
  });
});

describe("markDuplicates", () => {
  const base: TextCandidate = {
    key: "pdf-1",
    date: "2025-01-15",
    description: "GROCERY MART",
    amount: 45.67,
    type: "expenditure",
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

  it("flags a second identical row in the same file but keeps it", () => {
    const out = markDuplicates([base, { ...base, key: "pdf-2" }], []);
    expect(out[0].duplicate).toBe(false);
    expect(out[0].keep).toBe(true);
    expect(out[1].duplicate).toBe(true);
    expect(out[1].duplicateSource).toBe("file");
    expect(out[1].keep).toBe(true);
  });

  it("matches descriptions that differ only by punctuation", () => {
    const out = markDuplicates(
      [{ ...base, description: "GROCERY MART." }],
      [{ date: "2025-01-15", description: "grocery mart", amount: 45.67, type: "expenditure" }],
    );
    expect(out[0].duplicateSource).toBe("ledger");
    expect(out[0].keep).toBe(false);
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
