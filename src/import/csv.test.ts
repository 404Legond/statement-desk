import { describe, expect, it } from "vitest";
import { parseBankCsv, parseDelimited } from "./csv";
import { checkBalances } from "./reconcile";

describe("parseBankCsv", () => {
  it("reads an unsigned checking-style file and skips a broken row", () => {
    const csv = [
      "Date,Description,Amount",
      "01/15/2025,GROCERY MART,45.67",
      "01/16/2025,PAYROLL DEPOSIT,\"1,250.00\"",
      "not-a-date,Broken,12.00",
      "02/31/2025,Impossible,9.00",
    ].join("\n");
    const parsed = parseBankCsv(csv);
    expect(parsed.amountMode?.kind).toBe("magnitude");
    expect(parsed.candidates.map((c) => [c.date, c.type, c.amountCents])).toEqual([
      ["2025-01-15", "expenditure", 4567],
      ["2025-01-16", "income", 125000],
    ]);
    expect(parsed.errors.length).toBe(2);
  });

  it("uses debit and credit columns and reconciles opening to closing", () => {
    const csv = [
      "Date,Description,Debit,Credit,Balance",
      "01/01/2025,Beginning balance,,,1000.00",
      "01/15/2025,GROCERY MART,45.67,,",
      "01/16/2025,PAYROLL DEPOSIT,,1250.00,",
      "01/31/2025,Ending balance,,,2204.33",
    ].join("\n");
    const parsed = parseBankCsv(csv);
    expect(parsed.amountMode?.kind).toBe("columns");
    expect(parsed.openingCents).toBe(100000);
    expect(parsed.closingCents).toBe(220433);
    expect(parsed.candidates.map((c) => c.type)).toEqual(["expenditure", "income"]);
    const check = checkBalances({
      openingCents: parsed.openingCents,
      closingCents: parsed.closingCents,
      rows: parsed.candidates,
    });
    expect(check.status).toBe("ok");
    expect(check.deltaCents).toBe(0);
  });

  it("treats negative amounts as spend on checking files and as income on card files", () => {
    const checking = parseBankCsv(
      ["Date,Description,Amount", "01/15/2025,ATM WITHDRAWAL,-40.00", "01/16/2025,PAYROLL DEPOSIT,2000.00"].join("\n"),
    );
    expect(checking.amountMode).toMatchObject({ kind: "signed", convention: "debit-negative" });
    expect(checking.candidates.map((c) => c.type)).toEqual(["expenditure", "income"]);

    const card = parseBankCsv(
      ["Date,Description,Amount", "01/15/2025,GROCERY MART,45.67", "01/20/2025,PAYMENT THANK YOU,-45.67"].join("\n"),
    );
    expect(card.amountMode).toMatchObject({ kind: "signed", convention: "credit-negative", liability: true });
    expect(card.candidates.map((c) => c.type)).toEqual(["expenditure", "expenditure"]);
    expect(card.candidates[1]?.transfer).toBe(true);
  });

  it("reports a missing header and an unclosed quote instead of inventing rows", () => {
    expect(parseBankCsv("hello,world\n1,2").errors[0]?.message).toMatch(/Date column/i);
    expect(parseBankCsv("").errors[0]?.message).toMatch(/empty/i);
    expect(parseDelimited("Date,Description\n\"unterminated,1", ",").error).toMatch(/quoted field/i);
  });
});
