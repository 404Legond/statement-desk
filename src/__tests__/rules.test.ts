import { describe, expect, it } from "vitest";
import {
  addCategory,
  addRule,
  applyRules,
  matchRule,
  moveRule,
  patternMatches,
  updateRule,
} from "../categories/rules";
import { normalizeRule } from "../categories/store";
import type { Category, Rule, Transaction } from "../types";

const cats: Category[] = [
  { id: "subs", name: "Subscriptions", kind: "expenditure" },
  { id: "pay", name: "Paycheck", kind: "income" },
  { id: "xfer", name: "Transfers", kind: "either" },
  { id: "fees", name: "Fees", kind: "expenditure" },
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

describe("patternMatches", () => {
  it("does case-insensitive contains", () => {
    expect(patternMatches("NETFLIX.COM", "netflix")).toBe(true);
    expect(patternMatches("coffee", "tea")).toBe(false);
  });

  it("supports simple globs * and ?", () => {
    expect(patternMatches("uber trip nyc", "uber*")).toBe(true);
    expect(patternMatches("monthly bank fee", "*monthly*fee*")).toBe(true);
    expect(patternMatches("AB", "a?")).toBe(true);
    expect(patternMatches("uber", "lyft*")).toBe(false);
  });
});

describe("rules engine", () => {
  it("matches contains, first rule wins", () => {
    let rules: Rule[] = [];
    rules = addRule(rules, cats, "netflix", "subs");
    rules = addRule(rules, cats, "net", "xfer");
    const hit = matchRule({ description: "NETFLIX.COM", type: "expenditure" }, rules, cats);
    expect(hit?.category).toBe("subs");
  });

  it("skips disabled rules and kind mismatches", () => {
    let rules: Rule[] = [];
    rules = addRule(rules, cats, "acme", "subs");
    expect(matchRule({ description: "ACME PAYROLL", type: "income" }, rules, cats)).toBeUndefined();
    rules = addRule(rules, cats, "acme", "pay");
    expect(matchRule({ description: "ACME PAYROLL", type: "income" }, rules, cats)?.category).toBe("pay");
    rules = updateRule(rules, rules[1].id, { enabled: false });
    expect(matchRule({ description: "ACME PAYROLL", type: "income" }, rules, cats)).toBeUndefined();
  });

  it("respects matchField merchant vs description", () => {
    let rules: Rule[] = [];
    rules = addRule(rules, cats, "acme", "subs", { matchField: "merchant" });
    expect(
      matchRule({ description: "ACME CORP PAYMENT", type: "expenditure" }, rules, cats)?.category,
    ).toBe("subs"); // falls back to description when merchant missing
    expect(
      matchRule(
        { description: "PAYMENT REF 99", merchant: "ACME CORP", type: "expenditure" },
        rules,
        cats,
      )?.category,
    ).toBe("subs");
    rules = updateRule(rules, rules[0].id, { matchField: "description", pattern: "ref 99" });
    expect(
      matchRule(
        { description: "PAYMENT REF 99", merchant: "ACME CORP", type: "expenditure" },
        rules,
        cats,
      )?.category,
    ).toBe("subs");
    expect(
      matchRule(
        { description: "OTHER", merchant: "ref 99 nowhere", type: "expenditure" },
        rules,
        cats,
      ),
    ).toBeUndefined();
  });

  it("applyRules is suggest-only and clears needsReview", () => {
    let rules: Rule[] = [];
    rules = addRule(rules, cats, "coffee", "subs");
    const rows = [
      tx({ id: "a", description: "COFFEE SHOP", type: "expenditure", category: "", needsReview: true }),
      tx({ id: "b", description: "COFFEE SHOP", type: "expenditure", category: "food", needsReview: false }),
    ];
    const changed = applyRules(rows, rules, cats);
    expect(changed).toHaveLength(1);
    expect(changed[0].id).toBe("a");
    expect(changed[0].category).toBe("subs");
    expect(changed[0].needsReview).toBe(false);
  });

  it("moveRule reorders priority", () => {
    let rules = addRule([], cats, "a", "subs");
    rules = addRule(rules, cats, "ab", "xfer");
    rules = moveRule(rules, rules[1].id, -1);
    expect(rules[0].pattern).toBe("ab");
  });

  it("addCategory rejects duplicates", () => {
    expect(() => addCategory(cats, "Subscriptions")).toThrow(/already exists/);
  });

  it("normalizeRule migrates legacy match/categoryId", () => {
    expect(
      normalizeRule({ id: "r1", match: "Netflix", categoryId: "subs" }),
    ).toEqual({
      id: "r1",
      pattern: "Netflix",
      matchField: "any",
      category: "subs",
      enabled: true,
    });
    expect(
      normalizeRule({
        id: "r2",
        pattern: "uber*",
        matchField: "description",
        category: "fees",
        enabled: false,
      }),
    ).toEqual({
      id: "r2",
      pattern: "uber*",
      matchField: "description",
      category: "fees",
      enabled: false,
    });
  });
});

import { previewRules } from "../categories/rules";

describe("previewRules", () => {
  it("counts first-match fills on uncategorized rows only, skipping disabled", () => {
    const rules: Rule[] = [
      { id: "r1", pattern: "netflix", matchField: "any", category: "subs", enabled: true },
      { id: "r2", pattern: "net*", matchField: "any", category: "fees", enabled: true },
      { id: "r3", pattern: "netflix", matchField: "any", category: "fees", enabled: false },
    ];
    const txs = [
      tx({ id: "a", description: "NETFLIX.COM", type: "expenditure" }),
      tx({ id: "b", description: "NETGEAR", type: "expenditure" }),
      tx({ id: "c", description: "NETFLIX", type: "expenditure", category: "subs" }),
    ];
    const p = previewRules(txs, rules, cats);
    expect(p.get("r1")).toBe(1);
    expect(p.get("r2")).toBe(1);
    expect(p.get("r3")).toBeUndefined();
  });
});
