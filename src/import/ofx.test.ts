import { describe, expect, it } from "vitest";
import { parseOfx } from "./ofx";

describe("parseOfx", () => {
  it("reads signed OFX transactions and keeps account metadata", () => {
    const result = parseOfx(`
      <OFX><BANKACCTFROM><BANKID>123</BANKID><ACCTID>9876</ACCTID></BANKACCTFROM>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261201</DTPOSTED><TRNAMT>-12.34</TRNAMT><FITID>1</FITID><NAME> Coffee &amp; Tea </NAME></STMTTRN>
      <STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261202</DTPOSTED><TRNAMT>100.00</TRNAMT><FITID>2</FITID><MEMO>Paycheck</MEMO></STMTTRN>
      </OFX>`);
    expect(result.account).toBe("9876");
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0]).toMatchObject({ date: "2026-12-01", description: "Coffee & Tea", amountCents: 1234, type: "expenditure", account: "9876" });
    expect(result.candidates[1]).toMatchObject({ date: "2026-12-02", amountCents: 10000, type: "income" });
  });
});
