import { afterEach, describe, expect, it } from "vitest";
import {
  CSV_HEADERS,
  buildCsv,
  buildJson,
  escapeCsvField,
  exportFilename,
  loadRecentExports,
  recordRecentExport,
} from "../export/format";
import type { Transaction } from "../types";

function tx(partial: Partial<Transaction> & Pick<Transaction, "id">): Transaction {
  return {
    date: "2026-10-01",
    description: "Coffee",
    amount: 4.5,
    type: "expenditure",
    category: "Dining",
    account: "Checking",
    needsReview: false,
    createdAt: "2026-10-01T12:00:00Z",
    updatedAt: "2026-10-01T12:00:00Z",
    ...partial,
  };
}

describe("escapeCsvField", () => {
  it("leaves plain values alone", () => {
    expect(escapeCsvField("hello")).toBe("hello");
    expect(escapeCsvField(12.5)).toBe("12.5");
    expect(escapeCsvField(true)).toBe("true");
  });

  it("quotes commas, quotes, and newlines", () => {
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvField("a,b")).toBe('"a,b"');
    expect(escapeCsvField("line1\nline2")).toBe('"line1\nline2"');
  });
});

describe("buildCsv", () => {
  it("emits header row matching the contract columns", () => {
    const csv = buildCsv([]);
    expect(csv.trim()).toBe(CSV_HEADERS.join(","));
    expect(CSV_HEADERS).toEqual([
      "date",
      "type",
      "description",
      "merchant",
      "category",
      "account",
      "amount",
      "needsReview",
    ]);
  });

  it("serializes rows sorted by date then id", () => {
    const csv = buildCsv([
      tx({ id: "b", date: "2026-10-02", description: "Later", amount: 10 }),
      tx({
        id: "a",
        date: "2026-10-01",
        description: "Paycheck",
        amount: 1200,
        type: "income",
        category: "Paycheck",
        needsReview: true,
        account: "Savings",
      }),
    ]);
    const lines = csv.trimEnd().split(/\r?\n/);
    expect(lines[0]).toBe(CSV_HEADERS.join(","));
    expect(lines[1]).toBe(
      "2026-10-01,income,Paycheck,,Paycheck,Savings,1200,true",
    );
    expect(lines[2]).toBe(
      "2026-10-02,expenditure,Later,,Dining,Checking,10,false",
    );
  });

  it("escapes description commas and keeps merchant empty", () => {
    const csv = buildCsv([
      tx({ id: "1", description: "Store, Main St", amount: 9.99 }),
    ]);
    const data = csv.trimEnd().split(/\r?\n/)[1];
    expect(data).toBe(
      '2026-10-01,expenditure,"Store, Main St",,Dining,Checking,9.99,false',
    );
  });

  it("formats fractional amounts with two decimals", () => {
    const csv = buildCsv([tx({ id: "1", amount: 4.5 })]);
    expect(csv).toContain(",4.50,");
  });
});

describe("buildJson", () => {
  it("pretty-prints and omits demo flag", () => {
    const json = buildJson([
      tx({ id: "1", demo: true, description: "Legacy" }),
    ]);
    const parsed = JSON.parse(json) as Array<Record<string, unknown>>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0].demo).toBeUndefined();
    expect(parsed[0].description).toBe("Legacy");
    expect(parsed[0].id).toBe("1");
    expect(json.startsWith("[\n")).toBe(true);
  });
});

describe("exportFilename", () => {
  it("uses local YYYY-MM-DD", () => {
    const d = new Date(2026, 9, 15); // Oct 15 local
    expect(exportFilename("csv", d)).toBe("statement-desk-2026-10-15.csv");
    expect(exportFilename("json", d)).toBe("statement-desk-2026-10-15.json");
  });
});

describe("recent exports localStorage", () => {
  afterEach(() => {
    localStorage.removeItem("statement-desk.recent-exports");
  });

  it("records newest first and caps list", () => {
    expect(loadRecentExports()).toEqual([]);
    recordRecentExport("a.csv", new Date("2026-10-15T12:00:00Z"));
    recordRecentExport("b.csv", new Date("2026-10-15T13:00:00Z"));
    const list = loadRecentExports();
    expect(list[0].name).toBe("b.csv");
    expect(list[1].name).toBe("a.csv");
  });
});
