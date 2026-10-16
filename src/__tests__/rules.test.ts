import { describe, expect, it } from "vitest";
import {
  addCategory,
  addRule,
  applyRules,
  matchRule,
  moveRule,
} from "../categories/rules";
import type { Category, CategorizationRule, Transaction } from "../types";

const cats: Category[] = [
  { id: "subs", name: "Subscriptions", kind: "expenditure" },
  { id: "pay", name: "Paycheck", kind: "income" },
  { id: "xfer", name: "Transfers", kind: "either" },
];

function tx(partial: Partial<Transaction> & Pick<Transaction, "description" | "type">): Transaction {
  const now = "2026-10-15T00:00:00Z";
  return {
    id: partial.id ?? "t1",
    date: "2026-10-01",
    amount: 10,
    category: "",
    needsReview: true,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

describe("rules engine", () => {
  it("matches contains, first rule wins", () => {
    let rules: CategorizationRule[] = [];
    rules = addRule(rules, cats, "netflix", "subs");
    rules = addRule(rules, cats, "net", "xfer");
    const hit = matchRule({ description: "NETFLIX.COM", type: "expenditure" }, rules, cats);
    expect(hit?.categoryId).toBe("subs");
  });

  it("skips rules whose kind doesn't fit", () => {
    let rules: CategorizationRule[] = [];
    rules = addRule(rules, cats, "acme", "subs");
    expect(matchRule({ description: "ACME PAYROLL", type: "income" }, rules, cats)).toBeUndefined();
    rules = addRule(rules, cats, "acme", "pay");
    expect(matchRule({ description: "ACME PAYROLL", type: "income" }, rules, cats)?.categoryId).toBe("pay");
  });

  it("applyRules is suggest-only", () => {
    let rules: CategorizationRule[] = [];
    rules = addRule(rules, cats, "coffee", "subs");
    const rows = [
      tx({ id: "a", description: "COFFEE SHOP", type: "expenditure", category: "" }),
      tx({ id: "b", description: "COFFEE SHOP", type: "expenditure", category: "food" }),
    ];
    const changed = applyRules(rows, rules, cats);
    expect(changed).toHaveLength(1);
    expect(changed[0].id).toBe("a");
    expect(changed[0].category).toBe("subs");
  });

  it("moveRule reorders priority", () => {
    let rules = addRule([], cats, "a", "subs");
    rules = addRule(rules, cats, "ab", "xfer");
    rules = moveRule(rules, rules[1].id, -1);
    expect(rules[0].match).toBe("ab");
  });

  it("addCategory rejects duplicates", () => {
    expect(() => addCategory(cats, "Subscriptions")).toThrow(/already exists/);
  });
});
