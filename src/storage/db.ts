import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { AppMeta, CategorizationRule, Category, Transaction } from "../types";
import { DEFAULT_CATEGORIES } from "../categories/defaults";
import { isBlankOrphanTransaction } from "./realData";

const DB_NAME = "statement-desk";
const DB_VERSION = 1;

interface StatementDeskDB extends DBSchema {
  transactions: {
    key: string;
    value: Transaction;
    indexes: { "by-type": string; "by-date": string };
  };
  categories: {
    key: string;
    value: Category;
  };
  rules: {
    key: string;
    value: CategorizationRule;
  };
  meta: {
    key: string;
    value: AppMeta | { key: string; value: unknown };
  };
  statements: {
    key: string;
    value: {
      id: string;
      name: string;
      mimeType: string;
      retained: boolean;
      blob?: Blob;
      createdAt: string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<StatementDeskDB>> | null = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<StatementDeskDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const tx = db.createObjectStore("transactions", { keyPath: "id" });
        tx.createIndex("by-type", "type");
        tx.createIndex("by-date", "date");
        db.createObjectStore("categories", { keyPath: "id" });
        db.createObjectStore("rules", { keyPath: "id" });
        db.createObjectStore("meta", { keyPath: "key" });
        db.createObjectStore("statements", { keyPath: "id" });
      },
    });
  }
  return dbPromise;
}

export async function ensureSeeded(): Promise<void> {
  const db = await getDb();
  const count = await db.count("categories");
  if (count === 0) {
    const tx = db.transaction("categories", "readwrite");
    await Promise.all([
      ...DEFAULT_CATEGORIES.map((c) => tx.store.put(c)),
      tx.done,
    ]);
  }
  const meta = await db.get("meta", "app");
  if (!meta) {
    await db.put("meta", {
      key: "app",
      schemaVersion: DB_VERSION,
      lastSavedAt: null,
    } as AppMeta & { key: string });
  }
}

export async function listTransactions(): Promise<Transaction[]> {
  const db = await getDb();
  return db.getAll("transactions");
}

export async function putTransaction(t: Transaction): Promise<void> {
  const db = await getDb();
  await db.put("transactions", t);
  await touchSaved();
}

export async function touchSaved(): Promise<string> {
  const db = await getDb();
  const now = new Date().toISOString();
  const existing = (await db.get("meta", "app")) as
    | (AppMeta & { key: string })
    | undefined;
  await db.put("meta", {
    key: "app",
    schemaVersion: existing?.schemaVersion ?? DB_VERSION,
    lastSavedAt: now,
  });
  return now;
}

export async function getLastSavedAt(): Promise<string | null> {
  const db = await getDb();
  const meta = (await db.get("meta", "app")) as
    | (AppMeta & { key: string })
    | undefined;
  return meta?.lastSavedAt ?? null;
}

/** Permanently clears all Statement Desk IndexedDB data. */
export async function eraseAllData(): Promise<void> {
  const db = await getDb();
  const stores = [
    "transactions",
    "categories",
    "rules",
    "meta",
    "statements",
  ] as const;
  const tx = db.transaction([...stores], "readwrite");
  await Promise.all([
    ...stores.map((s) => tx.objectStore(s).clear()),
    tx.done,
  ]);
  dbPromise = null;
  await ensureSeeded();
}

export async function deleteTransaction(id: string): Promise<string> {
  const db = await getDb();
  await db.delete("transactions", id);
  return touchSaved();
}

export async function saveTransaction(t: Transaction): Promise<string> {
  const db = await getDb();
  await db.put("transactions", t);
  return touchSaved();
}

export type StartupCleanupResult = {
  demoRemoved: number;
  blanksRemoved: number;
};

/**
 * Remove legacy sample rows and orphan blank Add-row stubs left by earlier sessions.
 * Keeps real $0 transactions that have a meaningful description (e.g. ADJUSTMENT).
 */
export async function clearDemoTransactions(
  opts: { touch?: boolean } = {},
): Promise<string | null> {
  const db = await getDb();
  const all = await db.getAll("transactions");
  const legacy = all.filter((t) => t.demo);
  const blanks = all.filter(
    (t) => !t.demo && isBlankOrphanTransaction(t),
  );
  const toDelete = [...legacy, ...blanks];
  if (toDelete.length === 0) {
    return null;
  }
  const tx = db.transaction("transactions", "readwrite");
  for (const t of toDelete) await tx.store.delete(t.id);
  await tx.done;
  if (legacy.length > 0) {
    console.info(`[statement-desk] purged ${legacy.length} legacy demo transaction(s)`);
  }
  if (blanks.length > 0) {
    console.info(`[statement-desk] cleaned ${blanks.length} orphan blank transaction(s)`);
  }
  return opts.touch === false ? null : touchSaved();
}

/** Pure selection used by cleanup — exported for unit tests. */
export function selectStartupCleanupTargets(all: Transaction[]): StartupCleanupResult & { ids: string[] } {
  const legacy = all.filter((t) => t.demo);
  const blanks = all.filter((t) => !t.demo && isBlankOrphanTransaction(t));
  return {
    demoRemoved: legacy.length,
    blanksRemoved: blanks.length,
    ids: [...legacy, ...blanks].map((t) => t.id),
  };
}
