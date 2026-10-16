import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { createAutosave } from "./autosave";
import { encryptBackup, decryptBackup } from "./backup";
import type { Transaction } from "../types";

const t = (id: string): Transaction => ({ id, date: "2026-01-02", description: "Coffee", amount: 4.5,
  type: "expenditure", category: "", needsReview: false, createdAt: "", updatedAt: "" });

describe("db", () => {
  it("saves, bulk-saves, deletes and stamps lastSavedAt", async () => {
    await db.ensureSeeded();
    await db.putTransaction(t("a"));
    await db.putTransactions([t("b"), t("c")]);
    await db.deleteTransaction("b");
    expect((await db.listTransactions()).map((r) => r.id).sort()).toEqual(["a", "c"]);
    expect(await db.getLastSavedAt()).toMatch(/^\d{4}-/);
  });

  it("only keeps statement blobs when keep-originals is on, and drops them when turned off", async () => {
    const blob = new Blob(["x"]);
    await db.saveStatement({ id: "s1", name: "a.pdf", mimeType: "application/pdf", blob });
    const d = await db.getDb();
    expect((await d.get("statements", "s1"))?.blob).toBeUndefined();
    await db.setKeepOriginals(true);
    await db.saveStatement({ id: "s2", name: "b.pdf", mimeType: "application/pdf", blob });
    expect((await d.get("statements", "s2"))?.retained).toBe(true);
    await db.setKeepOriginals(false);
    expect((await d.get("statements", "s2"))?.blob).toBeUndefined();
  });

  it("erase all removes every row and reseeds defaults only", async () => {
    await db.putTransaction(t("z"));
    await db.putRule({ id: "r", match: "cof", categoryId: "x" });
    await db.eraseAllData();
    expect(await db.listTransactions()).toEqual([]);
    expect(await db.listRules()).toEqual([]);
    expect(await db.getKeepOriginals()).toBe(false);
    expect((await db.listCategories()).length).toBeGreaterThan(0);
  });
});

describe("autosave", () => {
  it("coalesces writes per key and reports status", async () => {
    vi.useFakeTimers();
    const st: string[] = []; const calls: string[] = [];
    const a = createAutosave({ delayMs: 100, onStatus: (s) => st.push(s) });
    a.schedule("row1", async () => { calls.push("v1"); });
    a.schedule("row1", async () => { calls.push("v2"); });
    a.schedule("row2", async () => { calls.push("w"); });
    await vi.advanceTimersByTimeAsync(150);
    await a.flush();
    expect(calls).toEqual(["v2", "w"]);
    expect(st).toEqual(["saving", "saved"]);
    vi.useRealTimers();
  });

  it("reports errors instead of losing the failure", async () => {
    const st: string[] = [];
    const a = createAutosave({ onStatus: (s) => st.push(s) });
    a.schedule("k", async () => { throw new Error("quota"); });
    await a.flush();
    expect(st.at(-1)).toBe("error");
  });
});

describe("encrypted backup", () => {
  it("round-trips with the right passphrase and fails with the wrong one", async () => {
    const f = await encryptBackup({ rows: [t("a")] }, "hunter2");
    expect(f).not.toContain("Coffee");
    expect(await decryptBackup<{ rows: Transaction[] }>(f, "hunter2")).toEqual({ rows: [t("a")] });
    await expect(decryptBackup(f, "nope")).rejects.toThrow(/passphrase/);
  });
});
