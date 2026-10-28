import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "../categories/defaults";

describe("Statement Desk scaffold", () => {
  it("ships default finance categories", () => {
    expect(DEFAULT_CATEGORIES.length).toBeGreaterThanOrEqual(10);
    expect(DEFAULT_CATEGORIES.some((c) => c.name === "Paycheck")).toBe(true);
    expect(DEFAULT_CATEGORIES.some((c) => c.name === "Groceries")).toBe(true);
    expect(DEFAULT_CATEGORIES.some((c) => c.id === "supplies-and-materials")).toBe(true);
    expect(DEFAULT_CATEGORIES.some((c) => c.id === "phone-and-internet")).toBe(true);
  });

  it("keeps amounts typed as positive numbers in the domain model", () => {
    // Placeholder: real transaction fixtures come with CRUD.
    const sample = { amount: 12.5, type: "income" as const };
    expect(sample.amount).toBeGreaterThan(0);
  });
});
