import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { AppMeta, CategorizationRule, Category, Transaction } from "../types";
import { DEFAULT_CATEGORIES } from "../categories/defaults";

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

export async function deleteTransaction(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("transactions", id);
  await touchSaved();
}

/** Writes many transactions in one IndexedDB transaction (import commit, bulk edit). */
export async function putTransactions(rows: Transaction[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction("transactions", "readwrite");
  await Promise.all([...rows.map((r) => tx.store.put(r)), tx.done]);
  await touchSaved();
}

export async function listCategories(): Promise<Category[]> {
  return (await getDb()).getAll("categories");
}
export async function putCategory(c: Category): Promise<void> {
  await (await getDb()).put("categories", c);
  await touchSaved();
}
export async function deleteCategory(id: string): Promise<void> {
  await (await getDb()).delete("categories", id);
  await touchSaved();
}
export async function listRules(): Promise<CategorizationRule[]> {
  return (await getDb()).getAll("rules");
}
export async function putRule(r: CategorizationRule): Promise<void> {
  await (await getDb()).put("rules", r);
  await touchSaved();
}
export async function deleteRule(id: string): Promise<void> {
  await (await getDb()).delete("rules", id);
  await touchSaved();
}

/** Keep-original-statement toggle. Default off: originals are not stored. */
export async function getKeepOriginals(): Promise<boolean> {
  const row = (await (await getDb()).get("meta", "keepOriginals")) as
    | { key: string; value: unknown }
    | undefined;
  return row?.value === true;
}
export async function setKeepOriginals(on: boolean): Promise<void> {
  const db = await getDb();
  await db.put("meta", { key: "keepOriginals", value: on });
  if (!on) {
    // Turning it off drops any retained originals immediately.
    const all = await db.getAll("statements");
    const tx = db.transaction("statements", "readwrite");
    await Promise.all([
      ...all.map((st) => tx.store.put({ ...st, retained: false, blob: undefined })),
      tx.done,
    ]);
  }
}

/** Records a statement; the file blob is kept only when keep-originals is on. */
export async function saveStatement(st: {
  id: string; name: string; mimeType: string; blob?: Blob;
}): Promise<void> {
  const keep = await getKeepOriginals();
  await (await getDb()).put("statements", {
    id: st.id, name: st.name, mimeType: st.mimeType,
    retained: keep && !!st.blob, blob: keep ? st.blob : undefined,
    createdAt: new Date().toISOString(),
  });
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
  // Close and delete the whole database so nothing (including schema metadata) remains.
  db.close();
  dbPromise = null;
  await deleteDB(DB_NAME);
  await ensureSeeded();
}
