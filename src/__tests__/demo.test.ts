import { describe, expect, it } from "vitest";
import { buildDemoTransactions } from "../seed/demo";

describe("demo seed", () => {
  const rows = buildDemoTransactions("2026-10-15T00:00:00Z");
  it("ships ~8 income and ~10 expense rows, all flagged demo", () => {
    expect(rows.filter((r) => r.type === "income")).toHaveLength(8);
    expect(rows.filter((r) => r.type === "expenditure")).toHaveLength(10);
    expect(rows.every((r) => r.demo && r.amount > 0)).toBe(true);
  });
  it("includes needs-review rows and unique ids", () => {
    expect(rows.some((r) => r.needsReview)).toBe(true);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });
});

describe("demo months", () => {
  it("spans several months so the monthly chart has history", () => {
    const rows = buildDemoTransactions("2026-10-15T00:00:00Z");
    expect(new Set(rows.map((r) => r.date.slice(0, 7))).size).toBeGreaterThanOrEqual(4);
  });
});
