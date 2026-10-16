import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "../categories/defaults";
import {
  addCategory, addRule, applyRules, deleteCategory, matchRule, moveRule, renameCategory,
} from "../categories/rules";
import type { Transaction } from "../types";

const tx = (p: Partial<Transaction>): Transaction => ({
  id: "t", date: "2026-01-01", description: "", amount: 1, type: "expenditure", category: "",
  needsReview: false, createdAt: "", updatedAt: "", ...p,
});

describe("categories", () => {
  it("adds with unique slug and rejects duplicate names", () => {
    const c = addCategory(DEFAULT_CATEGORIES, "  Pet  Care ");
    expect(c.at(-1)).toEqual({ id: "pet-care", name: "Pet Care", kind: "either" });
    expect(() => addCategory(c, "pet care")).toThrow();
    expect(() => addCategory(c, "   ")).toThrow();
  });
  it("rename keeps id", () => {
    const c = renameCategory(DEFAULT_CATEGORIES, "food", "Dining");
    expect(c.find((x) => x.id === "food")?.name).toBe("Dining");
    expect(() => renameCategory(c, "food", "Rent")).toThrow();
  });
  it("delete drops rules and flags affected rows for review", () => {
    const rules = addRule([], DEFAULT_CATEGORIES, "netflix", "subscriptions");
    const r = deleteCategory(DEFAULT_CATEGORIES, rules, [tx({ id: "a", category: "subscriptions" }), tx({ id: "b", category: "rent" })], "subscriptions");
    expect(r.rules).toEqual([]);
    expect(r.changed.map((t) => [t.id, t.category, t.needsReview])).toEqual([["a", "", true]]);
  });
});

describe("rules", () => {
  const rules = addRule(addRule([], DEFAULT_CATEGORIES, "NETFLIX", "subscriptions"), DEFAULT_CATEGORIES, "acme payroll", "paycheck");
  it("matches case-insensitively and respects kind", () => {
    expect(matchRule(tx({ description: "Netflix.com  1234" }), rules, DEFAULT_CATEGORIES)?.categoryId).toBe("subscriptions");
    expect(matchRule(tx({ description: "ACME  Payroll", type: "expenditure" }), rules, DEFAULT_CATEGORIES)).toBeUndefined();
    expect(matchRule(tx({ description: "ACME PAYROLL", type: "income" }), rules, DEFAULT_CATEGORIES)?.categoryId).toBe("paycheck");
  });
  it("never overwrites a user's category", () => {
    const out = applyRules([tx({ id: "x", description: "NETFLIX", category: "entertainment" }), tx({ id: "y", description: "netflix" })], rules, DEFAULT_CATEGORIES);
    expect(out.map((t) => [t.id, t.category])).toEqual([["y", "subscriptions"]]);
  });
  it("earlier rule wins; order can change", () => {
    let r = addRule([], DEFAULT_CATEGORIES, "amazon", "shopping");
    r = addRule(r, DEFAULT_CATEGORIES, "amazon prime", "subscriptions");
    expect(matchRule(tx({ description: "AMAZON PRIME" }), r, DEFAULT_CATEGORIES)?.categoryId).toBe("shopping");
    r = moveRule(r, r[1].id, -1);
    expect(matchRule(tx({ description: "AMAZON PRIME" }), r, DEFAULT_CATEGORIES)?.categoryId).toBe("subscriptions");
  });
  it("rejects empty, unknown category and duplicates", () => {
    expect(() => addRule([], DEFAULT_CATEGORIES, " ", "food")).toThrow();
    expect(() => addRule([], DEFAULT_CATEGORIES, "x", "nope")).toThrow();
    expect(() => addRule(rules, DEFAULT_CATEGORIES, "netflix", "subscriptions")).toThrow();
  });
});
