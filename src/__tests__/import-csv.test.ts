import { describe, expect, it } from "vitest";
import { draftsToTransactions, parseCsvText } from "../import/parseCsv";

describe("parseCsvText", () => {
  it("parses Statement Desk CSV", () => {
    const csv = `\uFEFFDate,Description,Amount,Type,Category,Account,Needs review
2026-01-15,Paycheck,2500.00,income,paycheck,,no
2026-01-16,Coffee,-4.50,expenditure,food,,yes
`;
    const r = parseCsvText(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0].type).toBe("income");
    expect(r.rows[0].amount).toBe(2500);
    expect(r.rows[1].type).toBe("expenditure");
    expect(r.rows[1].amount).toBe(4.5);
    expect(r.rows[1].needsReview).toBe(true);
  });

  it("parses simple bank CSV with signed amounts", () => {
    const csv = `Date,Description,Amount
01/02/2026,ACME PAYROLL,1200.00
01/03/2026,GROCERY STORE,-56.78
`;
    const r = parseCsvText(csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows[0].date).toBe("2026-01-02");
    expect(r.rows[0].type).toBe("income");
    expect(r.rows[1].type).toBe("expenditure");
    expect(r.rows[1].amount).toBe(56.78);
  });

  it("rejects missing columns", () => {
    const r = parseCsvText("Foo,Bar\n1,2\n");
    expect(r.ok).toBe(false);
  });

  it("draftsToTransactions drops unchecked rows", () => {
    const r = parseCsvText(`Date,Description,Amount
2026-01-01,A,10
2026-01-02,B,20
`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    r.rows[1].keep = false;
    const txs = draftsToTransactions(r.rows);
    expect(txs).toHaveLength(1);
    expect(txs[0].description).toBe("A");
    expect(txs[0].demo).toBeUndefined();
  });
});
