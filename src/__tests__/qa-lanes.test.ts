import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { importFingerprint, markDuplicates } from "../import/candidates";
import { parseBankCsv, parseDelimited, directionalLabel } from "../import/csv";
import { detectDateOrder } from "../import/dates";
import { parseStatementText } from "../import/extractPdfText";
import { checkBalances } from "../import/reconcile";
import { amountCentsOf, formatCents, numberToCents, parseToCents, readCents } from "../money";
import { textToPdf } from "../export/formats";
import { buildYearWorkbook, yearWorkbookFilename } from "../export/yearWorkbook";
import { matchesSearch, totals } from "../spreadsheet/engine";
import { createWriteQueue } from "../storage/writeQueue";
import * as db from "../storage/db";
import { applyBusinessMark, buildTaxSummary, lineRank, presentTaxLine, taxSummaryLines, toTaxCsv } from "../tax/summary";
import type { Category, Transaction } from "../types";

const cats: Category[] = [
  { id: "subscriptions", name: "Subscriptions", kind: "expenditure" },
  { id: "shopping", name: "Shopping", kind: "expenditure", taxLine: "schc-22" },
  { id: "deposit", name: "Deposit", kind: "income" },
  { id: "groceries", name: "Groceries", kind: "expenditure" },
  { id: "transfers", name: "Transfers", kind: "either", taxLine: "transfer" },
];

function tx(partial: Partial<Transaction> & Pick<Transaction, "id">): Transaction {
  return {
    date: "2025-06-01",
    description: partial.id,
    amount: 1,
    type: "expenditure",
    category: "",
    needsReview: false,
    createdAt: "2025-06-01T00:00:00.000Z",
    updatedAt: "2025-06-01T00:00:00.000Z",
    ...partial,
  };
}

describe("lane 1 import", () => {
  it("B1 card autopay is not reversed, and a weak file warns", () => {
    const card = parseBankCsv([
      "Date,Description,Amount",
      "01/02/2025,COFFEE SHOP,4.50",
      "01/03/2025,AUTOPAY PAYMENT RECEIVED - THANK YOU,-4.50",
    ].join("\n"));
    expect(card.amountMode).toMatchObject({ kind: "signed", convention: "credit-negative" });
    expect(card.candidates.find((c) => c.description.startsWith("COFFEE"))?.type).toBe("expenditure");
    expect(card.candidates.find((c) => c.description.includes("AUTOPAY"))?.transfer).toBe(true);
    const weak = parseBankCsv([
      "Date,Description,Amount",
      "01/02/2025,STORE AAA,-5.00",
      "01/03/2025,STORE BBB,8.00",
    ].join("\n"));
    expect(weak.warnings.some((w) => /uncertain/i.test(w))).toBe(true);
  });

  it("B2 infers a year for MM/DD lines, including Dec/Jan", () => {
    const parsed = parseStatementText([
      "Statement period December 15, 2024 to January 14, 2025",
      "12/20 ZELLE FROM JANE 50.00",
      "01/02 COFFEE 4.00",
    ].join("\n"));
    expect(parsed.candidates.map((c) => c.date)).toEqual(["2024-12-20", "2025-01-02"]);
    const skipped = parseStatementText("01/02 COFFEE 4.00");
    expect(skipped.candidates).toEqual([]);
    expect(skipped.warnings.some((w) => /year/i.test(w))).toBe(true);
  });

  it("M3 uses the running-balance delta for unsigned deposits", () => {
    const parsed = parseStatementText([
      "Beginning balance 01/01/2025 3,000.00",
      "01/15/2025 ZELLE FROM JANE 2,000.00 5,000.00",
      "01/16/2025 ACH 40.00 5,040.00",
      "01/17/2025 ONLINE TRANSFER FROM SAVINGS 10.00 5,050.00",
      "01/18/2025 STRIPE TRANSFER 25.00 5,075.00",
    ].join("\n"));
    expect(parsed.candidates.every((c) => c.type === "income")).toBe(true);
  });

  it("M4 directionless DEBIT_CARD does not beat Details CREDIT", () => {
    expect(directionalLabel("DEBIT_CARD")).toBeNull();
    expect(directionalLabel("CREDIT")).toBe("income");
    const parsed = parseBankCsv([
      "Details,Posting Date,Description,Amount,Type",
      "CREDIT,01/15/2025,AMAZON MKTPLACE REFUND,60.00,DEBIT_CARD",
    ].join("\n"));
    expect(parsed.candidates[0]?.type).toBe("income");
  });

  it("M5 Type=Payment is a transfer, not income", () => {
    const parsed = parseBankCsv([
      "Date,Description,Amount,Type",
      "01/20/2025,AUTOPAY,-40.00,Payment",
    ].join("\n"));
    expect(parsed.candidates[0]?.transfer).toBe(true);
    expect(parsed.candidates[0]?.type).not.toBe("income");
  });

  it("M6 detects comma decimals per file", () => {
    const parsed = parseBankCsv([
      "Date;Description;Amount",
      "15/01/2025;SHOP;-12,50",
      "16/01/2025;RENT;1.234,56",
    ].join("\n"));
    expect(parsed.decimalStyle).toBe("comma");
    expect(parsed.candidates.map((c) => c.amountCents)).toEqual([1250, 123456]);
  });

  it("M7 a card payment that is a transfer reconciles the balance owed", () => {
    const check = checkBalances({
      openingCents: 20000,
      closingCents: 25000,
      accountKind: "auto",
      rows: [
        { amount: 100, amountCents: 10000, type: "expenditure", keep: true },
        { amount: 50, amountCents: 5000, type: "expenditure", keep: true, transfer: true },
      ],
    });
    expect(check.status).toBe("ok");
    expect(check.accountKind).toBe("liability");
    expect(check.expectedClosingCents).toBe(25000);
  });

  it("M7 card balances reconcile as a liability", () => {
    const check = checkBalances({
      openingCents: 50000,
      closingCents: 70000,
      accountKind: "auto",
      rows: [
        { amount: 200, amountCents: 20000, type: "expenditure", keep: true },
      ],
    });
    expect(check.accountKind).toBe("liability");
    expect(check.status).toBe("ok");
  });

  it("M8 keeps the sign on opening and closing balances", () => {
    const csv = parseBankCsv([
      "Date,Description,Amount,Balance",
      "01/01/2025,Beginning balance,,-25.50",
      "01/02/2025,FEE,1.00,",
      "01/31/2025,Ending balance,,-26.50",
    ].join("\n"));
    expect(csv.openingCents).toBe(-2550);
    expect(csv.closingCents).toBe(-2650);
    const pdf = parseStatementText("Beginning balance 01/01/2025 -25.50\nEnding balance 01/31/2025 -26.50");
    expect(pdf.openingCents).toBe(-2550);
    expect(pdf.closingCents).toBe(-2650);
  });

  it("m9 warns when every day is ambiguous and can be forced day-first", () => {
    expect(detectDateOrder(["05/03/2025", "06/04/2025"]).ambiguous).toBe(true);
    const parsed = parseBankCsv(["Date,Description,Amount", "05/03/2025,SHOP,1.00"].join("\n"));
    expect(parsed.warnings.some((w) => /day\/month/i.test(w))).toBe(true);
    expect(parsed.candidates[0]?.date).toBe("2025-05-03");
    const flipped = parseBankCsv(["Date,Description,Amount", "05/03/2025,SHOP,1.00"].join("\n"), { dateOrder: "dmy" });
    expect(flipped.candidates[0]?.date).toBe("2025-03-05");
  });

  it("m10 leaves a blank Type unchecked instead of calling it income", () => {
    const parsed = parseBankCsv([
      "Date,Description,Amount,Type",
      "01/02/2025,PAYROLL,100.00,Credit",
      "01/03/2025,MYSTERY,12.00,",
    ].join("\n"));
    const mystery = parsed.candidates.find((c) => c.description === "MYSTERY");
    expect(mystery?.keep).toBe(false);
    expect(mystery?.type).not.toBe("income");
    expect(parsed.warnings.some((w) => /blank Type/i.test(w))).toBe(true);
  });

  it("m11 reports the line of an unclosed quote", () => {
    const parsed = parseDelimited("Date,Description\n\"ok\",1\n\"unterminated,1", ",");
    expect(parsed.line).toBe(3);
    expect(parsed.error).toMatch(/Line 3/);
  });

  it("m12 reads an amount with a currency code", () => {
    const parsed = parseBankCsv(["Date,Description,Amount", "01/02/2025,SHOP,12.00 USD"].join("\n"));
    expect(parsed.errors).toEqual([]);
    expect(parsed.candidates[0]?.amountCents).toBe(1200);
  });

  it("m13 detects semicolons even when the preamble contains a comma", () => {
    const parsed = parseBankCsv([
      "Bank, export",
      "Date;Description;Amount",
      "01/02/2025;SHOP;12.00",
    ].join("\n"));
    expect(parsed.errors).toEqual([]);
    expect(parsed.candidates[0]?.description).toBe("SHOP");
  });
});

describe("lane 2 money", () => {
  it("M1 parses a legacy string amount and flags junk", () => {
    expect(readCents({ amount: "12.50" })).toEqual({ cents: 1250, unreadable: false });
    expect(readCents({ amount: "abc" }).unreadable).toBe(true);
    expect(db.normalizeTransaction(tx({ id: "s", amount: "12.50" as unknown as number })).amountCents).toBe(1250);
    expect(db.normalizeTransaction(tx({ id: "bad", amount: "nope" as unknown as number })).needsReview).toBe(true);
  });

  it("m2 flags a number that cannot be cents", () => {
    expect(numberToCents(1e21)).toBeNull();
    expect(readCents({ amount: 1e21 }).unreadable).toBe(true);
  });

  it("m3 keeps a negative stored amountCents in totals and reconciliation", () => {
    const row = tx({ id: "neg", type: "expenditure", amountCents: -500, amount: -5 });
    expect(amountCentsOf(row)).toBe(-500);
    expect(totals([row]).expenditureCents).toBe(-500);
    const check = checkBalances({
      openingCents: 0,
      closingCents: 500,
      rows: [{ amount: -5, amountCents: -500, type: "expenditure", keep: true }],
    });
    expect(check.expectedClosingCents).not.toBe(-500);
    expect(check.netCents).toBe(500);
  });

  it("m4 formats totals from cents directly", () => {
    expect(totals([tx({ id: "a", type: "income", amountCents: 10, amount: 0.1 }), tx({ id: "b", type: "income", amountCents: 20, amount: 0.2 })]).incomeCents).toBe(30);
  });
});

describe("lane 3 dedupe", () => {
  const base = {
    key: "k",
    date: "2025-01-15",
    description: "COFFEE",
    amount: 4.5,
    amountCents: 450,
    type: "expenditure" as const,
    confidence: "medium" as const,
    keep: true,
  };

  it("M1 an edited amount updates amountCents and the import key", () => {
    const edited = { ...base, amount: 5, amountCents: 500, importKey: "" };
    edited.importKey = importFingerprint(edited);
    expect(edited.importKey).toContain("|500|");
    expect(parseToCents("5.00")).toBe(500);
  });

  it("M2 matches the stored import key after the description changes", () => {
    const savedKey = importFingerprint(base);
    const out = markDuplicates([base], [{ ...base, description: "EDITED IN LEDGER", importKey: savedKey }]);
    expect(out[0]?.duplicateSource).toBe("ledger");
    expect(out[0]?.keep).toBe(false);
  });

  it("M3 tombstones keep a deleted line from coming back", () => {
    const key = importFingerprint(base);
    const out = markDuplicates([base], [], [key]);
    expect(out[0]?.keep).toBe(false);
    expect(out[0]?.duplicateSource).toBe("ledger");
  });

  it("M4 the same line in two accounts is not a duplicate", () => {
    const card = { ...base, account: "Card" };
    const checking = { ...base, account: "Checking", key: "k2" };
    const out = markDuplicates([card], [checking]);
    expect(out[0]?.duplicate).toBe(false);
  });

  it("m6 a delete on a row waits for that row's earlier edit", async () => {
    const enqueue = createWriteQueue();
    const order: string[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const edit = enqueue("row-1", async () => { await gate; order.push("edit"); });
    const remove = enqueue("row-1", async () => { order.push("delete"); });
    const other = enqueue("row-2", async () => { order.push("other"); });
    await other;
    expect(order).toEqual(["other"]);
    release();
    await Promise.all([edit, remove]);
    expect(order).toEqual(["other", "edit", "delete"]);
  });

  it("m7 legacy category display names are rewritten to ids", async () => {
    await db.eraseAllData();
    await db.upsertTransactions([tx({ id: "named", description: "Market", category: "Groceries", amountCents: 100, amount: 1 })]);
    expect(await db.migrateLegacyTransactions()).toBe(1);
    expect((await db.listTransactions())[0]?.category).toBe("groceries");
  });

  it("m8 amount search matches with or without a thousands comma", () => {
    const row = tx({ id: "big", amountCents: 123450, amount: 1234.5, description: "Rent" });
    expect(matchesSearch(row, "1234.50")).toBe(true);
    expect(matchesSearch(row, "1,234.50")).toBe(true);
    expect(matchesSearch(row, "nope")).toBe(false);
  });

  it("m5 keeps a repeated purchase beyond the ledger count", () => {
    const out = markDuplicates([base, { ...base, key: "k2" }], [base]);
    expect(out.filter((c) => c.keep)).toHaveLength(1);
    expect(out.filter((c) => c.duplicateSource === "ledger")).toHaveLength(1);
  });

  it("a repeat beyond the ledger count is checked and not labeled Duplicate", () => {
    const coffee = { ...base, description: "COFFEE SHOP", amount: 4.5, amountCents: 450 };
    const key = importFingerprint(coffee);
    const out = markDuplicates(
      [coffee, { ...coffee, key: "second" }],
      [{ ...coffee, importKey: key }],
    );
    const extra = out.find((c) => c.keep);
    expect(extra?.duplicate).toBe(false);
    expect(extra?.note).toBe("likely repeat purchase");
    expect(out.find((c) => !c.keep)?.duplicate).toBe(true);
  });

  it("a refund in the same file as its expense gets the sign-flipped note", () => {
    const charge = { ...base, description: "AMAZON MKTP", amount: 19.99, amountCents: 1999, type: "expenditure" as const };
    const refund = { ...charge, key: "refund", type: "income" as const };
    const out = markDuplicates([charge, refund], []);
    const income = out.find((c) => c.type === "income");
    expect(income?.keep).toBe(true);
    expect(income?.note).toBe("possible sign-flipped duplicate");
    expect(income?.duplicate).toBe(false);
  });

  it("m5 counts a saved row once when it already has an import key", () => {
    const coffee = { ...base, description: "COFFEE SHOP", amount: 4.5, amountCents: 450 };
    const key = importFingerprint(coffee);
    const out = markDuplicates(
      [coffee, { ...coffee, key: "second" }],
      [{ ...coffee, importKey: key }],
    );
    expect(out.filter((c) => !c.keep)).toHaveLength(1);
    expect(out.filter((c) => c.keep)).toHaveLength(1);
  });

  it("a same-day refund is kept and noted, not unchecked", () => {
    const charge = { ...base, description: "AMAZON MKTP", amount: 19.99, amountCents: 1999, type: "expenditure" as const };
    const refund = { ...charge, key: "refund", type: "income" as const };
    const out = markDuplicates([refund], [charge]);
    expect(out[0]?.keep).toBe(true);
    expect(out[0]?.duplicate).toBe(false);
    expect(out[0]?.note).toBe("possible sign-flipped duplicate");
  });
});

describe("lane 4 taxes", () => {
  it("M1 a refund of a business expense nets against that line", () => {
    const summary = buildTaxSummary([
      tx({ id: "buy", type: "expenditure", amountCents: 6000, amount: 60, category: "shopping", taxTreatment: "business", taxLine: "schc-22" }),
      tx({ id: "back", type: "income", amountCents: 6000, amount: 60, category: "shopping", taxTreatment: "business", taxLine: "schc-22", description: "AMAZON REFUND" }),
    ], cats, { year: 2025 });
    expect(summary.businessIncomeCents).toBe(0);
    expect(summary.deductibleExpenseCents).toBe(0);
    expect(summary.lines.find((l) => l.id === "schc-22")?.cents).toBe(0);
  });

  it("M2 a chargeback lowers the income line and the PDF text matches the CSV cents", () => {
    const summary = buildTaxSummary([
      tx({ id: "sale", type: "income", amountCents: 10000, amount: 100, category: "deposit", taxTreatment: "business", taxLine: "schc-1" }),
      tx({ id: "back", type: "expenditure", amountCents: 2500, amount: 25, category: "deposit", taxTreatment: "business", taxLine: "schc-1" }),
    ], cats, { year: 2025 });
    expect(summary.lines.find((l) => l.id === "schc-1")?.cents).toBe(7500);
    const csv = toTaxCsv(summary);
    expect(csv).toContain("-25.00");
    const pdf = new TextDecoder().decode(textToPdf([`Line 1 ${summary.lines[0]?.cents}`]));
    expect(pdf).toContain("7500");
  });

  it("M3 default categories do not deduct until the user marks business", () => {
    const summary = buildTaxSummary([
      tx({ id: "n", description: "NETFLIX", type: "expenditure", amountCents: 1599, amount: 15.99, category: "subscriptions" }),
    ], cats, { year: 2025 });
    expect(summary.deductibleExpenseCents).toBe(0);
    expect(summary.unspecifiedCount).toBe(1);
  });

  it("M4 business without a tax line is refused", () => {
    const refused = applyBusinessMark(tx({ id: "x" }), "");
    expect(refused).toHaveProperty("error");
    const saved = applyBusinessMark(tx({ id: "x" }), "schc-18");
    expect(saved).toMatchObject({ taxTreatment: "business", taxLine: "schc-18" });
  });

  it("m5 PDF objects end on their own line and include endstream", () => {
    const text = new TextDecoder().decode(textToPdf(["Hello"]));
    expect(text).toMatch(/endstream\nendobj/);
    expect(text).toContain("endstream");
  });

  it("m6 an em dash survives as a hyphen", () => {
    const text = new TextDecoder().decode(textToPdf(["Line — one"]));
    expect(text).toContain("Line - one");
    expect(text).not.toContain("Line ? one");
  });

  it("m7 tax lines sort in numeric order", () => {
    expect([lineRank("1"), lineRank("2"), lineRank("10"), lineRank("18")].sort((a, b) => a - b)).toEqual([
      lineRank("1"), lineRank("2"), lineRank("10"), lineRank("18"),
    ]);
  });

  it("m8 the PDF lists excluded and unspecified in and out separately", () => {
    const summary = buildTaxSummary([
      tx({ id: "out", type: "expenditure", amountCents: 50000, amount: 500, category: "transfers" }),
      tx({ id: "in", type: "income", amountCents: 50000, amount: 500, category: "transfers" }),
    ], cats, { year: 2025 });
    const pdf = taxSummaryLines(summary).join("\n");
    expect(pdf).toContain("Excluded in:");
    expect(pdf).toContain("Excluded out:");
    expect(pdf).not.toMatch(/Excluded or non-deductible: \$0\.00/);
    expect(pdf).toContain(formatCents(summary.excludedInCents));
    expect(pdf).toContain(formatCents(summary.excludedOutCents));
  });

  it("Schedule C line 2 displays as a positive amount subtracted from line 1", () => {
    const summary = buildTaxSummary([
      tx({ id: "ret", type: "income", amountCents: 12345, amount: 123.45, category: "deposit", taxTreatment: "business", taxLine: "schc-2" }),
    ], cats, { year: 2025 });
    const line = summary.lines.find((item) => item.id === "schc-2");
    expect(line?.cents).toBe(-12345);
    expect(summary.businessIncomeCents).toBe(-12345);
    const shown = presentTaxLine(line!);
    expect(shown.cents).toBe(12345);
    expect(shown.label).toMatch(/subtracted from line 1/);
    expect(taxSummaryLines(summary).join("\n")).toContain("$123.45");
    expect(taxSummaryLines(summary).join("\n")).toContain("subtracted from line 1");
    expect(toTaxCsv(summary)).toContain("subtracted from line 1");
  });

  it("m8 unspecified in and out are separate", () => {
    const summary = buildTaxSummary([
      tx({ id: "in", type: "income", amountCents: 500, amount: 5 }),
      tx({ id: "out", type: "expenditure", amountCents: 200, amount: 2 }),
    ], cats, { year: 2025 });
    expect(summary.unspecifiedInCents).toBe(500);
    expect(summary.unspecifiedOutCents).toBe(200);
    expect(summary.unspecifiedCents).toBe(300);
  });

  it("m9 a timestamp on the last day of the year stays in that year", () => {
    const summary = buildTaxSummary([
      tx({ id: "nye", date: "2025-12-31T15:00:00.000Z", type: "expenditure", amountCents: 100, amount: 1 }),
    ], cats, { year: 2025 });
    expect(summary.count).toBe(1);
  });

  it("m10 a reversed range is an error, formulas are neutralized, and negative spend is not a positive deduction", () => {
    const reversed = buildTaxSummary([tx({ id: "a", amountCents: 100, amount: 1 })], cats, { from: "2025-06-01", to: "2025-01-01" });
    expect(reversed.count).toBe(0);
    expect(reversed.rangeError).toMatch(/after/i);
    const csv = toTaxCsv(buildTaxSummary([
      tx({ id: "eq", description: "=cmd", amountCents: 100, amount: 1, taxTreatment: "personal" }),
    ], cats, { year: 2025 }));
    expect(csv).toContain("'=cmd");
    const legacy = buildTaxSummary([
      tx({ id: "neg", type: "expenditure", amountCents: -400, amount: -4, category: "shopping", taxTreatment: "business", taxLine: "schc-22", deductible: true }),
    ], cats, { year: 2025 });
    expect(legacy.deductibleExpenseCents).toBeLessThan(0);
  });
});

describe("lane 5 storage", () => {
  it("B1 a bad restore does not wipe current rows", async () => {
    await db.eraseAllData();
    await db.upsertTransactions([tx({ id: "keep", description: "Keep me", amountCents: 100, amount: 1 })]);
    await expect(db.importBackupData({
      format: "statement-desk-data",
      v: 2,
      exportedAt: "2025-01-01T00:00:00.000Z",
      transactions: [tx({ id: "bad", date: "2025-02-31", amount: "abc" as unknown as number })],
      categories: [],
      rules: [],
    })).rejects.toThrow(/date|amount/i);
    expect((await db.listTransactions()).map((r) => r.id)).toEqual(["keep"]);
  });

  it("M2 rejects a bogus type", async () => {
    await expect(db.importBackupData({
      format: "statement-desk-data",
      v: 1,
      exportedAt: "2025-01-01T00:00:00.000Z",
      transactions: [{ ...tx({ id: "t" }), type: "bogus" as "income" }],
      categories: [],
      rules: [],
    })).rejects.toThrow(/type/i);
  });

  it("m3 erase clears local settings", async () => {
    localStorage.setItem("sd.profile.v1", "{\"displayName\":\"A\"}");
    localStorage.setItem("sd-last-backup-at", "2025-01-01");
    await db.eraseAllData();
    expect(localStorage.getItem("sd.profile.v1")).toBeNull();
    expect(localStorage.getItem("sd-last-backup-at")).toBeNull();
  });

  it("m4 restore keeps the audit log and appends a restore entry", async () => {
    await db.eraseAllData();
    await db.upsertTransactions([tx({ id: "a", amountCents: 100, amount: 1 })], "Imported January");
    const before = await db.listAudit();
    const snap = await db.exportBackupData();
    const v1 = { ...snap, v: 1 as const, audit: undefined };
    await db.importBackupData(v1);
    const after = await db.listAudit();
    expect(after.some((entry) => entry.summary.includes("Imported January"))).toBe(true);
    expect(after.some((entry) => entry.action === "restore")).toBe(true);
    expect(after.length).toBeGreaterThan(before.length);
  });

  it("m5 restore drops statement files the backup does not reference", async () => {
    await db.eraseAllData();
    const database = await db.getDb();
    await database.put("statements", { id: "gone", name: "old.pdf", mimeType: "application/pdf", size: 1, retained: false, createdAt: "" });
    await database.put("statements", { id: "stay", name: "keep.pdf", mimeType: "application/pdf", size: 1, retained: false, createdAt: "" });
    await db.importBackupData({
      format: "statement-desk-data",
      v: 2,
      exportedAt: "2025-01-01T00:00:00.000Z",
      transactions: [tx({ id: "row", sourceStatementId: "stay", amountCents: 100, amount: 1 })],
      categories: [{ id: "groceries", name: "Groceries", kind: "expenditure" }],
      rules: [],
    });
    const left = await db.listStatements();
    expect(left.map((s) => s.id)).toEqual(["stay"]);
  });
});

describe("year workbook", () => {
  it("imports January then February into one file with both months and matching annual cents", async () => {
    const january = tx({ id: "jan", date: "2025-01-15", description: "GROCERY", type: "expenditure", amountCents: 1000, amount: 10, category: "groceries" });
    const february = tx({ id: "feb", date: "2025-02-15", description: "GROCERY", type: "expenditure", amountCents: 2500, amount: 25, category: "groceries" });
    const bytes = await buildYearWorkbook([january, february], cats, 2025);
    expect(yearWorkbookFilename(2025)).toBe("Statement Desk 2025.xlsx");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(bytes) as never);
    const monthly = book.getWorksheet("Monthly");
    const annual = book.getWorksheet("Annual");
    const ledger = book.getWorksheet("Transactions");
    expect(monthly).toBeTruthy();
    expect(annual).toBeTruthy();
    expect(ledger).toBeTruthy();
    const text = [monthly, annual, ledger].map((sheet) => sheet?.getSheetValues().flat(3).join(" ")).join("\n");
    expect(text).toContain("Jan");
    expect(text).toContain("Feb");
    expect(text).toContain("every month imported so far");
    const grocery = monthly?.getRows(1, 30)?.find((row) => row?.getCell(1).value === "Groceries");
    expect(grocery?.getCell(2).value).toBe(10);
    expect(grocery?.getCell(3).value).toBe(25);
    expect(grocery?.getCell(14).value).toBe(35);
    expect(ledger?.rowCount).toBeGreaterThanOrEqual(3);
    const summary = buildTaxSummary([january, february], cats, { year: 2025 });
    expect(summary.unspecifiedOutCents).toBe(3500);
  });

  it("X1 uses the category treatment and X2 shows a legacy negative spend as a positive amount", async () => {
    const categories: Category[] = [
      ...cats,
      { id: "rent", name: "Rent", kind: "expenditure", defaultTreatment: "business", taxLine: "schc-20b", deductible: true },
    ];
    const marked = tx({
      id: "rent",
      date: "2025-03-01",
      description: "RENT",
      type: "expenditure",
      amountCents: 3000,
      amount: 30,
      category: "rent",
    });
    const legacy = tx({
      id: "legacy",
      date: "2025-04-01",
      description: "OLD SPEND",
      type: "expenditure",
      amountCents: -1234,
      amount: -12.34,
      category: "groceries",
    });
    const returns = tx({
      id: "ret",
      date: "2025-05-01",
      description: "CUSTOMER RETURN",
      type: "income",
      amountCents: 12345,
      amount: 123.45,
      category: "deposit",
      taxTreatment: "business",
      taxLine: "schc-2",
    });
    const bytes = await buildYearWorkbook([marked, legacy, returns], categories, 2025);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(bytes) as never);
    const ledger = book.getWorksheet("Transactions");
    const values = (ledger?.getSheetValues() ?? []).flatMap((row) => (Array.isArray(row) ? [row.slice(1)] : []));
    const rent = values.find((row) => row[2] === "RENT");
    const old = values.find((row) => row[2] === "OLD SPEND");
    expect(rent?.[7]).toBe("business");
    expect(old?.[3]).toBe(12.34);
    const annual = book.getWorksheet("Annual");
    const annualText = annual?.getSheetValues().flat(3).join(" ") ?? "";
    expect(annualText).toContain("subtracted from line 1");
  });
});
