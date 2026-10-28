import { describe, expect, it } from "vitest";
import { isNumericAmountText } from "../money";
import { parseBankCsv } from "./csv";
import { candidatesFromText, joinPositionedText, parseStatementText } from "./extractPdfText";
import { checkBalances } from "./reconcile";

const checking = [
  "Description,,Summary Amt.",
  'Beginning balance as of 06/01/2026,,"3,412.88"',
  'Total credits,,"4,150.00"',
  'Total debits,,"-3,981.42"',
  'Ending balance as of 06/30/2026,,"3,581.46"',
  "",
  "Date,Description,Amount,Running Bal.",
  '06/01/2026,Beginning balance as of 06/01/2026,,"3,412.88"',
  '06/02/2026,"CHECKCARD 0601 STARBUCKS STORE 12345 SEATTLE WA",-12.03,"3,400.85"',
  '06/03/2026,"CHECKCARD 0602 NETFLIX.COM 800-585-8131 CA",-11.10,"3,389.75"',
  '06/04/2026,"PAYROLL ACME CORP DES:DIR DEP",2500.00,"5,889.75"',
].join("\n");

const creditCard = [
  "Posted Date,Reference Number,Payee,Address,Amount",
  "03/15/2026,552812345678,NETFLIX.COM,LOS GATOS CA,-15.49",
  "03/17/2026,734098765432,THE HOME DEPOT #1950,CHICAGO IL,-224.51",
  "03/18/2026,410612341234,PAYMENT - THANK YOU,,1284.60",
].join("\n");

describe("Bank of America CSV", () => {
  it("skips the checking summary and keeps merchant names out of the amount column", () => {
    const parsed = parseBankCsv(checking);
    expect(parsed.errors).toEqual([]);
    expect(parsed.openingCents).toBe(341288);
    expect(parsed.closingCents).toBe(358146);
    expect(parsed.candidates.map((row) => row.description)).toEqual([
      "CHECKCARD 0601 STARBUCKS STORE 12345 SEATTLE WA",
      "CHECKCARD 0602 NETFLIX.COM 800-585-8131 CA",
      "PAYROLL ACME CORP DES:DIR DEP",
    ]);
    expect(parsed.candidates.map((row) => [row.amountCents, row.type])).toEqual([
      [1203, "expenditure"],
      [1110, "expenditure"],
      [250000, "income"],
    ]);
    for (const row of parsed.candidates) expect(isNumericAmountText(row.description)).toBe(false);
  });

  it("maps a credit-card Payee column and ignores the reference number", () => {
    const parsed = parseBankCsv(creditCard);
    expect(parsed.errors).toEqual([]);
    expect(parsed.candidates.map((row) => row.description)).toEqual([
      "NETFLIX.COM",
      "THE HOME DEPOT #1950",
      "PAYMENT - THANK YOU",
    ]);
    expect(parsed.candidates.map((row) => row.amountCents)).toEqual([1549, 22451, 128460]);
    expect(parsed.candidates[2]?.transfer).toBe(true);
    expect(parsed.candidates.some((row) => row.description.includes("552812345678"))).toBe(false);
    for (const row of parsed.candidates) expect(isNumericAmountText(row.description)).toBe(false);
  });

  it("swaps columns when Description is amounts and Amount is the merchant", () => {
    const csv = [
      "Date,Description,Amount,Running Bal.",
      "01/15/2026,-12.03,CHECKCARD 0115 STARBUCKS STORE 12345,3400.85",
      "01/16/2026,-11.10,CHECKCARD 0116 NETFLIX.COM,3389.75",
    ].join("\n");
    const parsed = parseBankCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.warnings.some((warning) => /swapped/i.test(warning))).toBe(true);
    expect(parsed.candidates.map((row) => row.description)).toEqual([
      "CHECKCARD 0115 STARBUCKS STORE 12345",
      "CHECKCARD 0116 NETFLIX.COM",
    ]);
    expect(parsed.candidates.map((row) => row.amountCents)).toEqual([1203, 1110]);
  });

  it("flags a description column that is only amounts when no merchant column exists", () => {
    const csv = [
      "Date,Description,Amount",
      "01/15/2026,-12.03,-12.03",
      "01/16/2026,-11.10,-11.10",
    ].join("\n");
    const parsed = parseBankCsv(csv);
    expect(parsed.candidates).toHaveLength(2);
    expect(parsed.candidates.every((row) => row.description === "")).toBe(true);
    expect(parsed.candidates.every((row) => row.keep === false && /amount/i.test(row.issue ?? ""))).toBe(true);
    expect(parsed.candidates.map((row) => row.amountCents)).toEqual([1203, 1110]);
  });
});

describe("Bank of America statement text", () => {
  it("reads a merchant from the line under a date and amount", () => {
    const parsed = parseStatementText([
      "Bank of America",
      "Beginning balance as of January 15, 2026 $1,234.56",
      "Ending balance as of January 31, 2026 $3,711.43",
      "01/15/2026 -12.03",
      "CHECKCARD 0115 STARBUCKS STORE 12345 SEATTLE WA",
      "01/16/2026 -11.10",
      "NETFLIX.COM 800-585-8131 CA",
      "01/31/2026 2,500.00",
      "PAYROLL ACME CORP DES:DIR DEP",
    ].join("\n"));
    expect(parsed.openingCents).toBe(123456);
    expect(parsed.closingCents).toBe(371143);
    expect(parsed.candidates.map((row) => row.description)).toEqual([
      "CHECKCARD 0115 STARBUCKS STORE 12345 SEATTLE WA",
      "NETFLIX.COM 800-585-8131 CA",
      "PAYROLL ACME CORP DES:DIR DEP",
    ]);
    expect(parsed.candidates.map((row) => [row.amountCents, row.type])).toEqual([
      [1203, "expenditure"],
      [1110, "expenditure"],
      [250000, "income"],
    ]);
    for (const row of parsed.candidates) expect(isNumericAmountText(row.description)).toBe(false);
  });

  it("rebuilds a row when PDF text was stored column by column", () => {
    const text = joinPositionedText([
      { str: "-12.03", x: 420, y: 700 },
      { str: "-11.10", x: 420, y: 678 },
      { str: "01/15/2026", x: 36, y: 700 },
      { str: "01/16/2026", x: 36, y: 678 },
      { str: "STARBUCKS STORE 12345", x: 150, y: 700 },
      { str: "NETFLIX.COM", x: 150, y: 678 },
    ]);
    expect(text).toBe([
      "01/15/2026 STARBUCKS STORE 12345 -12.03",
      "01/16/2026 NETFLIX.COM -11.10",
    ].join("\n"));
    const rows = candidatesFromText(text);
    expect(rows.map((row) => row.description)).toEqual(["STARBUCKS STORE 12345", "NETFLIX.COM"]);
    expect(rows.map((row) => row.amountCents)).toEqual([1203, 1110]);
  });

  it("reads a Bank of America checking statement by section and reconciles", () => {
    const text = [
      "Bank of America",
      "February 1, 2025 through February 28, 2025",
      "Account summary",
      "Beginning balance on February 1, 2025 $4,250.18",
      "Deposits and other additions 2,967.00",
      "ATM and debit card subtractions -109.55",
      "Other subtractions -0.00",
      "Checks -45.00",
      "Service fees -16.00",
      "Ending balance on February 28, 2025 $7,046.63",
      "",
      "Deposits and other additions",
      "Date Description Amount",
      "02/03/25 PAYROLL ACME CORP DES:DIR DEP 2,500.00",
      "02/14/25 MOBILE DEPOSIT 467.00",
      "Total deposits and other additions $2,967.00",
      "",
      "--- page 2 ---",
      "Withdrawals and other subtractions",
      "Date Description Amount",
      "02/03/25 CHECKCARD 0202 STARBUCKS STORE 12345",
      "SEATTLE WA 12.03",
      "02/04/25 CHECKCARD 0203 NETFLIX.COM 800-585-8131 CA 11.10",
      "02/13/25 CHECKCARD 0212 WHOLE FOODS MARKET 10234 LOS ANGELES CA 86.42",
      "Total withdrawals and other subtractions $109.55",
      "",
      "Checks",
      "Date Check number Amount",
      "02/10/25 1042 45.00",
      "Total checks $45.00",
      "",
      "Service fees",
      "Date Transaction description Amount",
      "02/28/25 MONTHLY SERVICE FEE 16.00",
      "Total service fees $16.00",
      "",
      "--- page 3 ---",
      "Daily ledger balances",
      "Date Balance Date Balance",
      "02/03 9.53 02/04 297.85 02/15 4,261.28",
    ].join("\n");
    const parsed = parseStatementText(text, { dateOrder: "dmy" });
    expect(parsed.dateOrder).toBe("mdy");
    expect(parsed.dateOrderAmbiguous).toBe(false);
    expect(parsed.warnings.some((warning) => /day-first|unsigned/i.test(warning))).toBe(false);
    expect(parsed.openingCents).toBe(425018);
    expect(parsed.closingCents).toBe(704663);
    expect(parsed.amountMode).toMatchObject({ kind: "signed", convention: "debit-negative", liability: false });
    expect(parsed.accountKind).toBe("asset");
    expect(parsed.candidates.map((row) => [row.date, row.description, row.type, row.amountCents])).toEqual([
      ["2025-02-03", "PAYROLL ACME CORP DES:DIR DEP", "income", 250000],
      ["2025-02-14", "MOBILE DEPOSIT", "income", 46700],
      ["2025-02-03", "CHECKCARD 0202 STARBUCKS STORE 12345 SEATTLE WA", "expenditure", 1203],
      ["2025-02-04", "CHECKCARD 0203 NETFLIX.COM 800-585-8131 CA", "expenditure", 1110],
      ["2025-02-13", "CHECKCARD 0212 WHOLE FOODS MARKET 10234 LOS ANGELES CA", "expenditure", 8642],
      ["2025-02-10", "Check 1042", "expenditure", 4500],
      ["2025-02-28", "MONTHLY SERVICE FEE", "expenditure", 1600],
    ]);
    expect(parsed.candidates.some((row) => row.amountCents === 953 || row.amountCents === 29785)).toBe(false);
    const balance = checkBalances({
      openingCents: parsed.openingCents,
      closingCents: parsed.closingCents,
      rows: parsed.candidates,
      accountKind: "asset",
    });
    expect(balance.status).toBe("ok");
    expect(balance.deltaCents).toBe(0);
  });

  it("reads a Bank of America BUSINESS checking statement and reconciles", () => {
    const text = [
      "Bank of America",
      "1.888.BUSINESS (1.888.287.4637)",
      "P.O. Box 25118",
      "Tampa, FL 33622-5118",
      "January 1, 2025 through January 31, 2025",
      "Account summary",
      "Beginning balance on January 1, 2025 $9.53",
      "Deposits and other credits 3,763.00",
      "Withdrawals and other debits -3,458.68",
      "Service fees -16.00",
      "Ending balance on January 31, 2025 $297.85",
      "",
      "Deposits and other credits",
      "Date Description Amount",
      "01/06/25 MOBILE DEPOSIT 467.00",
      "01/15/25 PAYROLL ACME CORP DES:DIR DEP 3,296.00",
      "Total deposits and other credits $3,763.00",
      "",
      "--- page 2 ---",
      "Withdrawals and other debits - continued",
      "Date Description Amount",
      "01/08/25 CHECKCARD 0107 STARBUCKS STORE 12345 SEATTLE WA 12.03",
      "01/20/25 ACH DEBIT RENT 3,446.65",
      "Total withdrawals and other debits -$3,458.68",
      "",
      "Service fees - continued",
      "01/31/25 MONTHLY SERVICE FEE 16.00",
      "Total service fees -$16.00",
    ].join("\n");
    const parsed = parseStatementText(text, { dateOrder: "dmy" });
    expect(parsed.dateOrder).toBe("mdy");
    expect(parsed.warnings.some((warning) => /day-first|mixes month/i.test(warning))).toBe(false);
    expect(parsed.warnings.some((warning) => /is off by/i.test(warning))).toBe(false);
    expect(parsed.openingCents).toBe(953);
    expect(parsed.closingCents).toBe(29785);
    expect(parsed.candidates.map((row) => [row.date, row.type, row.amountCents])).toEqual([
      ["2025-01-06", "income", 46700],
      ["2025-01-15", "income", 329600],
      ["2025-01-08", "expenditure", 1203],
      ["2025-01-20", "expenditure", 344665],
      ["2025-01-31", "expenditure", 1600],
    ]);
    expect(parsed.candidates.some((row) => /888|BUSINESS|Tampa|33622/i.test(row.description))).toBe(false);
    const balance = checkBalances({
      openingCents: parsed.openingCents,
      closingCents: parsed.closingCents,
      rows: parsed.candidates,
      accountKind: "asset",
    });
    expect(balance.status).toBe("ok");
    expect(balance.deltaCents).toBe(0);
  });

  it("names the Bank of America section whose rows do not match the summary", () => {
    const text = [
      "Bank of America",
      "Beginning balance on January 1, 2025 $9.53",
      "Deposits and other credits 3,763.00",
      "Withdrawals and other debits -3,458.68",
      "Ending balance on January 31, 2025 $297.85",
      "Deposits and other credits",
      "01/06/25 MOBILE DEPOSIT 467.00",
      "Withdrawals and other debits",
      "01/08/25 CHECKCARD STARBUCKS 12.03",
    ].join("\n");
    const parsed = parseStatementText(text);
    expect(parsed.warnings.some((warning) => /Deposits is off by/i.test(warning))).toBe(true);
    expect(parsed.warnings.some((warning) => /Withdrawals is off by/i.test(warning))).toBe(true);
  });

  it("does not keep a bare amount as the description", () => {
    const rows = candidatesFromText("01/15/2026 -12.03\n01/16/2026 -11.10");
    expect(rows.map((row) => row.description)).toEqual(["", ""]);
    expect(rows.every((row) => row.keep === false)).toBe(true);
    expect(rows.map((row) => row.amountCents)).toEqual([1203, 1110]);
  });
});
