import { describe, expect, it } from "vitest";
import {
  brainCategoryLabel,
  classifyMoneyType,
  smartGuess,
  suggestCategory,
} from "../import/classifyType";
import { resolveTaxLineId } from "../reports/taxLines";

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
    expect(classifyMoneyType("ZELLE JOHN SMITH", 75)).toBe("income");
  });

  it("treats Zelle you send as spend / Transfers", () => {
    expect(classifyMoneyType("Zelle to Jordan", 40)).toBe("expenditure");
    expect(suggestCategory("Zelle to Jordan", "expenditure")).toBe("transfers");
  });

  it("marks purchases as spend", () => {
    expect(classifyMoneyType("GROCERY MART", 45.67)).toBe("expenditure");
    expect(classifyMoneyType("POS PURCHASE STARBUCKS", 6.5)).toBe("expenditure");
  });
});

describe("tax guideline spend categories", () => {
  it("maps supplies, vehicle, ads, insurance, phone", () => {
    expect(suggestCategory("HOME DEPOT #1234", "expenditure")).toBe("supplies-and-materials");
    expect(suggestCategory("SHELL GAS STATION", "expenditure")).toBe("vehicle-business-mileage");
    expect(suggestCategory("UBER TRIP HELP.UBER.COM", "expenditure")).toBe("vehicle-business-mileage");
    expect(suggestCategory("PARKING DOWNTOWN", "expenditure")).toBe("vehicle-business-mileage");
    expect(suggestCategory("FACEBOOK ADS META", "expenditure")).toBe("advertising");
    expect(suggestCategory("GOOGLE ADS CLICK", "expenditure")).toBe("advertising");
    expect(suggestCategory("GEICO AUTO PREMIUM", "expenditure")).toBe("insurance-and-licenses");
    expect(suggestCategory("BUSINESS LICENSE FEE", "expenditure")).toBe("insurance-and-licenses");
    expect(suggestCategory("VERIZON WIRELESS", "expenditure")).toBe("phone-and-internet");
    expect(suggestCategory("COMCAST XFINITY", "expenditure")).toBe("phone-and-internet");
  });

  it("rolls helpers into Other on the tax statement", () => {
    expect(suggestCategory("MONTHLY SERVICE FEE", "expenditure")).toBe("fees");
    expect(suggestCategory("NETFLIX.COM SUBSCRIPTION", "expenditure")).toBe("sub");
    expect(suggestCategory("STARBUCKS STORE 123", "expenditure")).toBe("gen-exp");
    expect(resolveTaxLineId({ type: "expenditure", category: "fees" })).toBe("other-business-expenses");
    expect(resolveTaxLineId({ type: "expenditure", category: "sub" })).toBe("other-business-expenses");
    expect(resolveTaxLineId({ type: "expenditure", category: "gen-exp" })).toBe("other-business-expenses");
    expect(resolveTaxLineId({ type: "expenditure", category: "supplies-and-materials" })).toBe(
      "supplies-and-materials",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "vehicle-business-mileage" })).toBe(
      "vehicle-business-mileage",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "advertising" })).toBe("advertising");
    expect(resolveTaxLineId({ type: "expenditure", category: "insurance-and-licenses" })).toBe(
      "insurance-and-licenses",
    );
    expect(resolveTaxLineId({ type: "expenditure", category: "phone-and-internet" })).toBe(
      "phone-and-internet",
    );
  });

  it("labels short pills for Import", () => {
    expect(brainCategoryLabel("vehicle-business-mileage")).toBe("Vehicle");
    expect(brainCategoryLabel("advertising")).toBe("Advertising");
    expect(brainCategoryLabel("insurance-and-licenses")).toBe("Insurance");
    expect(brainCategoryLabel("phone-and-internet")).toBe("Phone/Net");
    expect(brainCategoryLabel("supplies-and-materials")).toBe("Supplies");
    expect(brainCategoryLabel("other-business-expenses")).toBe("Other biz");
  });

  it("maps Zelle income to Deposit", () => {
    expect(smartGuess("Zelle payment from Pat", 90).category).toBe("deposit");
  });
});
