import { describe, expect, it } from "vitest";
import {
  brainCategoryLabel,
  classifyMoneyType,
  smartGuess,
  suggestCategory,
} from "../import/classifyType";

describe("classifyMoneyType", () => {
  it("marks payroll and deposits as income", () => {
    expect(classifyMoneyType("PAYROLL DEPOSIT ACME CORP", 1250)).toBe("income");
    expect(classifyMoneyType("Direct Dep WALMART PAY", 800)).toBe("income");
    expect(classifyMoneyType("MOBILE DEPOSIT", 200)).toBe("income");
  });

  it("treats Zelle payments to you as income (bank wording variants)", () => {
    expect(classifyMoneyType("Zelle from Jordan", 40)).toBe("income");
    expect(classifyMoneyType("ZELLE PAYMENT FROM JANE DOE CONF#123", 85)).toBe("income");
    expect(classifyMoneyType("Zelle payment Maria Lopez", 120)).toBe("income");
    expect(classifyMoneyType("ZELLE TRANSFER FROM SAM", 50)).toBe("income");
    expect(classifyMoneyType("ZELLE JOHN SMITH", 75)).toBe("income");
    expect(classifyMoneyType("Venmo from Alex", 20)).toBe("income");
    expect(classifyMoneyType("CASH APP*ALEX RECEIVED", 30)).toBe("income");
  });

  it("treats Zelle you send as spend / Transfers", () => {
    expect(classifyMoneyType("Zelle to Jordan", 40)).toBe("expenditure");
    expect(suggestCategory("Zelle to Jordan", "expenditure")).toBe("transfers");
    expect(classifyMoneyType("ZELLE PAYMENT TO JANE DOE", 85)).toBe("expenditure");
    expect(classifyMoneyType("PAYMENT TO SAM ZELLE", 50)).toBe("expenditure");
  });

  it("marks purchases and fees as spend", () => {
    expect(classifyMoneyType("GROCERY MART", 45.67)).toBe("expenditure");
    expect(classifyMoneyType("POS PURCHASE STARBUCKS", 6.5)).toBe("expenditure");
    expect(classifyMoneyType("ATM WITHDRAWAL", 60)).toBe("expenditure");
    expect(classifyMoneyType("MONTHLY SERVICE FEE", 12)).toBe("expenditure");
    expect(classifyMoneyType("UBER TRIP HELP.UBER.COM", 18.2)).toBe("expenditure");
  });

  it("respects CR / DR markers", () => {
    expect(classifyMoneyType("ACME CORP 1,000.00 CR", 1000)).toBe("income");
    expect(classifyMoneyType("STORE 40.00 DR", 40)).toBe("expenditure");
  });

  it("does not treat CREDIT CARD purchases as income", () => {
    expect(classifyMoneyType("CREDIT CARD PURCHASE AMAZON", 32)).toBe("expenditure");
  });

  it("treats negative amounts as spend when wording is unclear", () => {
    expect(classifyMoneyType("UNKNOWN COUNTERPARTY", -22.5)).toBe("expenditure");
  });

  it("treats card payment thank-you as spend on checking", () => {
    expect(classifyMoneyType("PAYMENT THANK YOU", 500)).toBe("expenditure");
  });
});

describe("suggestCategory / smartGuess", () => {
  it("maps fees, supply, sub, gen-exp", () => {
    expect(suggestCategory("MONTHLY SERVICE FEE", "expenditure")).toBe("fees");
    expect(suggestCategory("HOME DEPOT #1234", "expenditure")).toBe("supply");
    expect(suggestCategory("NETFLIX.COM SUBSCRIPTION", "expenditure")).toBe("sub");
    expect(suggestCategory("SHELL GAS STATION", "expenditure")).toBe("gen-exp");
    expect(suggestCategory("STARBUCKS STORE 123", "expenditure")).toBe("gen-exp");
    expect(suggestCategory("LUNCH CHIPOTLE", "expenditure")).toBe("gen-exp");
  });

  it("maps Zelle income to Deposit", () => {
    expect(smartGuess("Zelle payment from Pat", 90).category).toBe("deposit");
    expect(smartGuess("ZELLE MARIA LOPEZ", 40).type).toBe("income");
    expect(smartGuess("ZELLE MARIA LOPEZ", 40).category).toBe("deposit");
  });

  it("labels short categories for the Import UI", () => {
    expect(brainCategoryLabel("gen-exp")).toBe("Gen Exp");
    expect(brainCategoryLabel("sub")).toBe("Sub");
    expect(brainCategoryLabel("supply")).toBe("Supply");
    expect(brainCategoryLabel("fees")).toBe("Fees");
  });
});
