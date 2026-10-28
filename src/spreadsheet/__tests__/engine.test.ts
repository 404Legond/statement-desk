import { describe, expect, it } from "vitest";
import * as E from "../engine";
import type { Transaction } from "../../types";

const mk = (id: string, type: Transaction["type"], amount: number, extra: Partial<Transaction> = {}) =>
  E.createRow(type, { id, amount, date: "2026-01-0" + id.slice(-1), description: "Row " + id, category: "Food", ...extra });

const base = () => [mk("a1", "income", 100), mk("b2", "expenditure", 30.1), mk("c3", "expenditure", 0.2), mk("d4", "income", 5)];

describe("engine", () => {
  it("parses amounts", () => {
    expect(E.parseAmount("$1,234.50")).toBe(1234.5);
    expect(E.parseAmount("(12)")).toBe(12);
    expect(E.parseAmount("1.005")).toBe(1.01);
    expect(E.parseAmount("abc")).toBeNull();
    expect(E.parseAmount("")).toBeNull();
  });
  it("updates cells and rejects bad values", () => {
    const r = base();
    expect(E.updateCell(r, "a1", "amount", "x")).toBe(r);
    expect(E.updateCell(r, "a1", "date", "2026-02-30")).toBe(r);
    expect(E.updateCell(r, "a1", "amount", "1,000")[0].amount).toBe(1000);
    expect(E.updateCell(r, "a1", "description", "Pay")[0].description).toBe("Pay");
  });
  it("adds after a row, deletes, moves between columns", () => {
    let r = E.addRow(base(), mk("e5", "income", 1), "a1");
    expect(r[1].id).toBe("e5");
    r = E.deleteRows(r, ["e5", "c3"]);
    expect(r.map((x) => x.id)).toEqual(["a1", "b2", "d4"]);
    r = E.setType(r, ["b2"], "income");
    expect(E.totals(r)).toMatchObject({ income: 135.1, expenditure: 0, net: 135.1 });
  });
  it("reorders within a column, skipping the other type", () => {
    const r = E.moveRow(base(), "d4", -1);
    expect(r.map((x) => x.id)).toEqual(["d4", "b2", "c3", "a1"]);
    expect(E.moveRow(base(), "a1", -1).map((x) => x.id)).toEqual(["a1", "b2", "c3", "d4"]);
  });
  it("bulk edits", () => {
    const r = E.bulkUpdate(base(), ["b2", "c3"], { category: "Fees", needsReview: true });
    expect(r.filter((x) => x.category === "Fees").length).toBe(2);
  });
  it("filters and searches", () => {
    const r = E.bulkUpdate(base(), ["c3"], { needsReview: true, account: "Visa" });
    expect(E.applyFilter(r, { needsReview: true }).map((x) => x.id)).toEqual(["c3"]);
    expect(E.applyFilter(r, { search: "visa" }).map((x) => x.id)).toEqual(["c3"]);
    expect(E.applyFilter(r, { dateFrom: "2026-01-02", dateTo: "2026-01-03" }).length).toBe(2);
  });
  it("sorts stably and computes cent-exact totals", () => {
    expect(E.sortRows(base(), "amount", "desc").map((x) => x.id)).toEqual(["a1", "b2", "d4", "c3"]);
    expect(E.totals(base())).toMatchObject({ income: 105, expenditure: 30.3, net: 74.7 });
    const pennies = [E.createRow("income", { id: "p1", amount: 0.1, date: "2026-01-01" }), E.createRow("income", { id: "p2", amount: 0.2, date: "2026-01-01" })];
    expect(E.totals(pennies).income).toBe(0.3);
  });
});
