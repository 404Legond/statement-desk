import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { createAutosave } from "./autosave";
import { encryptBackup, decryptBackup } from "./backup";
import { BUSINESS_EXPENSE_CATEGORIES } from "../categories/defaults";
import type { Transaction } from "../types";

const t = (id: string): Transaction => ({ id, date: "2026-01-02", description: "Coffee", amount: 4.5,
  type: "expenditure", category: "", needsReview: false, createdAt: "", updatedAt: "" });

describe("storage", () => {
  it("upserts many rows and stamps lastSavedAt", async () => {
    await db.ensureSeeded();
    await db.upsertTransactions([t("a"), t("b")]);
    await db.upsertTransactions([{ ...t("a"), amount: 9 }]);
    const rows = await db.listTransactions();
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === "a")?.amount).toBe(9);
    expect(await db.getLastSavedAt()).toMatch(/^\d{4}-/);
  });

  it("backup JSON round-trips and replaces current data; rejects junk", async () => {
    const snap = await db.exportBackupData();
    await db.upsertTransactions([t("extra")]);
    await db.importBackupData(snap);
    expect((await db.listTransactions()).map((r) => r.id).sort()).toEqual(["a", "b"]);
    await expect(db.importBackupData({} as never)).rejects.toThrow(/backup/);
    expect(await db.listTransactions()).toHaveLength(2);
  });

  it("keep-originals defaults off and turning it off drops blobs", async () => {
    expect(await db.getKeepOriginals()).toBe(false);
    const d = await db.getDb();
    await d.put("statements", { id: "s", name: "x.pdf", mimeType: "application/pdf", size: 1, retained: true, blob: new Blob(["x"]), createdAt: "" });
    await db.setKeepOriginals(false);
    expect((await d.get("statements", "s"))?.blob).toBeUndefined();
  });

  it("adds Schedule C categories without duplicating or deleting existing ones", async () => {
    await db.ensureSeeded();
    const database = await db.getDb();
    await database.put("categories", { id: "custom-shop", name: "My shop", kind: "expenditure" });
    for (const cat of BUSINESS_EXPENSE_CATEGORIES) await database.delete("categories", cat.id);
    expect((await db.listCategories()).some((cat) => cat.name === "Advertising")).toBe(false);
    expect((await db.listCategories()).some((cat) => cat.name === "My shop")).toBe(true);
    expect(await db.ensureBusinessExpenseCategories()).toBe(BUSINESS_EXPENSE_CATEGORIES.length);
    expect(await db.ensureBusinessExpenseCategories()).toBe(0);
    const names = (await db.listCategories()).map((cat) => cat.name);
    expect(names.filter((name) => name === "Advertising")).toEqual(["Advertising"]);
    expect(names.filter((name) => name === "My shop")).toEqual(["My shop"]);
    expect(names).toContain("Paycheck");
    const phone = (await db.listCategories()).find((cat) => cat.name === "Phone and internet (business portion)");
    expect(phone).toMatchObject({ kind: "expenditure", taxLine: "schc-25", defaultTreatment: "business", deductible: true });
  });

  it("erase all clears rows and settings, keeps default categories", async () => {
    await db.setKeepOriginals(true);
    await db.eraseAllData();
    expect(await db.listTransactions()).toEqual([]);
    expect(await db.getKeepOriginals()).toBe(false);
    expect((await db.listCategories()).length).toBeGreaterThan(0);
  });
});

describe("autosave", () => {
  it("coalesces writes per key and reports status", async () => {
    vi.useFakeTimers();
    const st: string[] = []; const calls: string[] = [];
    const a = createAutosave({ delayMs: 100, onStatus: (s) => st.push(s) });
    a.schedule("r", async () => { calls.push("v1"); });
    a.schedule("r", async () => { calls.push("v2"); });
    await vi.advanceTimersByTimeAsync(150); await a.flush();
    expect(calls).toEqual(["v2"]); expect(st).toEqual(["saving", "saved"]);
    vi.useRealTimers();
  });
  it("surfaces save errors", async () => {
    const st: string[] = [];
    const a = createAutosave({ onStatus: (s) => st.push(s) });
    a.schedule("k", async () => { throw new Error("quota"); });
    await a.flush();
    expect(st.at(-1)).toBe("error");
  });
});

describe("encrypted backup", () => {
  it("round-trips with the passphrase and fails without it", async () => {
    const f = await encryptBackup({ rows: [t("a")] }, "pw");
    expect(f).not.toContain("Coffee");
    expect(await decryptBackup(f, "pw")).toEqual({ rows: [t("a")] });
    await expect(decryptBackup(f, "no")).rejects.toThrow(/passphrase/);
  });
});
