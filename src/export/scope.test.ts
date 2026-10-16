import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import { filterByScope } from "./scope";

function t(partial: Partial<Transaction> & Pick<Transaction, "id" | "type">): Transaction {
  return {
    date: "2025-01-01",
    description: "x",
    amount: 1,
    category: "",
    needsReview: false,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    ...partial,
  };
}

describe("filterByScope", () => {
  const rows = [
    t({ id: "1", type: "income", needsReview: true }),
    t({ id: "2", type: "expenditure" }),
    t({ id: "3", type: "income" }),
  ];

  it("returns all / income / spend / needsReview without inventing rows", () => {
    expect(filterByScope(rows, "all")).toHaveLength(3);
    expect(filterByScope(rows, "income").map((r) => r.id)).toEqual(["1", "3"]);
    expect(filterByScope(rows, "expenditure").map((r) => r.id)).toEqual(["2"]);
    expect(filterByScope(rows, "needsReview").map((r) => r.id)).toEqual(["1"]);
  });
});

import { filterByRange, summarizeScope } from "./scope";

describe("range + summary", () => {
  const rows = [
    t({ id: "a", type: "income", date: "2025-01-05", amount: 0.1 }),
    t({ id: "b", type: "expenditure", date: "2025-02-01", amount: 0.2, needsReview: true }),
    t({ id: "c", type: "expenditure", date: "2025-03-01", amount: 10 }),
  ];
  it("filters inclusive ranges", () => {
    expect(filterByRange(rows, { from: "2025-02-01", to: "2025-02-01" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterByRange(rows, {})).toHaveLength(3);
  });
  it("summarizes in whole cents", () => {
    expect(summarizeScope(rows)).toEqual({
      count: 3, incomeCents: 10, spendCents: 1020, needsReview: 1, first: "2025-01-05", last: "2025-03-01",
    });
  });
});
