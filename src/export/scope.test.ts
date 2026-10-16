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
