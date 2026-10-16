import { describe, expect, it } from "vitest";
import { candidatesFromText } from "./extractPdfText";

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
