import { describe, expect, it } from "vitest";
import { formatCents, numberToCents, parseToCents, sumCents } from "./money";

describe("parseToCents", () => {
  it("parses symbols, thousands, parentheses, and half-up rounding without binary floats", () => {
    expect(parseToCents("$1,234.56")).toBe(123456);
    expect(parseToCents("(12.30)")).toBe(-1230);
    expect(parseToCents("1.005")).toBe(101);
    expect(parseToCents("1.004")).toBe(100);
    expect(parseToCents("10.10")).toBe(1010);
    expect(parseToCents(".5")).toBe(50);
    expect(parseToCents("45.67CR")).toBe(4567);
    expect(parseToCents("abc")).toBeNull();
    expect(parseToCents("")).toBeNull();
  });
});

describe("numberToCents", () => {
  it("recovers 0.1 and 0.2 as 30 cents together", () => {
    expect(numberToCents(0.1)).toBe(10);
    expect(numberToCents(0.2)).toBe(20);
    expect(sumCents([numberToCents(0.1) ?? 0, numberToCents(0.2) ?? 0])).toBe(30);
    expect(numberToCents(1.005)).toBe(101);
  });

  it("formats from integer cents", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(-50)).toBe("-$0.50");
    expect(formatCents(1010, { symbol: false })).toBe("10.10");
  });
});
