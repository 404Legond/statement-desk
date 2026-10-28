import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { DEFAULT_CATEGORIES } from "../categories/defaults";
import { amountCentsOf, centsToNumber, formatCents } from "../money";
import type { AppMeta, AuditEntry, Category, Rule, Transaction } from "../types";
import { isLegacyPlaceholderStub } from "./realData";

export type StoredStatement = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  retained: boolean;
  blob?: Blob;
  createdAt: string;
};
const DB_NAME = "statement-desk";
const DB_VERSION = 2;
const AUDIT_CAP = 2000;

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
    value: Rule;
  };
  meta: {
    key: string;
    value: AppMeta | { key: string; value: unknown };
  };
  statements: {
    key: string;
    value: StoredStatement;
  };
  audit: {
    key: string;
    value: AuditEntry;
  };
}

let dbPromise: Promise<IDBPDatabase<StatementDeskDB>> | null = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<StatementDeskDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const tx = db.createObjectStore("transactions", { keyPath: "id" });
          tx.createIndex("by-type", "type");
          tx.createIndex("by-date", "date");
          db.createObjectStore("categories", { keyPath: "id" });
          db.createObjectStore("rules", { keyPath: "id" });
          db.createObjectStore("meta", { keyPath: "key" });
          db.createObjectStore("statements", { keyPath: "id" });
        }
        if (oldVersion < 2 && !db.objectStoreNames.contains("audit")) {
          db.createObjectStore("audit", { keyPath: "id" });
        }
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

export function normalizeTransaction(t: Transaction): Transaction {
  const cents = amountCentsOf(t);
  return { ...t, amountCents: cents, amount: centsToNumber(cents) };
}

function diffSummary(prev: Transaction | undefined, next: Transaction): string | null {
  if (!prev) {
    return `Added ${next.type} ${formatCents(amountCentsOf(next))} ${next.description || "(blank)"} on ${next.date}`;
  }
  const changes: string[] = [];
  if (prev.date !== next.date) changes.push(`date ${prev.date} → ${next.date}`);
  if (prev.description !== next.description) changes.push("description");
  if (amountCentsOf(prev) !== amountCentsOf(next)) {
    changes.push(`amount ${formatCents(amountCentsOf(prev))} → ${formatCents(amountCentsOf(next))}`);
  }
  if (prev.type !== next.type) changes.push(`type ${prev.type} → ${next.type}`);
  if (prev.category !== next.category) changes.push("category");
  if ((prev.account ?? "") !== (next.account ?? "")) changes.push("account");
  if (prev.needsReview !== next.needsReview) changes.push(next.needsReview ? "flagged for review" : "cleared review");
  if ((prev.taxTreatment ?? "") !== (next.taxTreatment ?? "")) changes.push(`treatment ${next.taxTreatment ?? "unspecified"}`);
  if (prev.deductible !== next.deductible) changes.push(next.deductible ? "marked deductible" : "deductible flag changed");
  if (!changes.length) return null;
  return `Updated ${next.date} ${next.description || "(blank)"}: ${changes.join(", ")}`;
}

async function appendAudit(entry: Omit<AuditEntry, "id" | "at">): Promise<void> {
  const db = await getDb();
  const row: AuditEntry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    action: entry.action,
    transactionId: entry.transactionId,
    summary: entry.summary.slice(0, 500),
  };
  await db.put("audit", row);
  const count = await db.count("audit");
  if (count <= AUDIT_CAP) return;
  const all = await db.getAll("audit");
  all.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const extra = all.slice(0, count - AUDIT_CAP);
  const del = db.transaction("audit", "readwrite");
  await Promise.all([...extra.map((e) => del.store.delete(e.id)), del.done]);
}

export async function recordAudit(entry: Omit<AuditEntry, "id" | "at">): Promise<void> {
  await appendAudit(entry);
}

export async function listAudit(): Promise<AuditEntry[]> {
  const db = await getDb();
  const all = await db.getAll("audit");
  return all.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
}

export async function listTransactions(): Promise<Transaction[]> {
  const db = await getDb();
  const rows = await db.getAll("transactions");
  return rows.map(normalizeTransaction);
}

export async function putTransaction(t: Transaction): Promise<void> {
  await saveTransaction(t);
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
    "audit",
  ] as const;
  const tx = db.transaction([...stores], "readwrite");
  await Promise.all([
    ...stores.map((s) => tx.objectStore(s).clear()),
    tx.done,
  ]);
  db.close(); // don't leak the old connection
  dbPromise = null;
  await ensureSeeded();
  await appendAudit({ action: "erase", summary: "Erased all local Statement Desk data" });
}

export async function deleteTransaction(id: string): Promise<string> {
  const db = await getDb();
  const prev = await db.get("transactions", id);
  await db.delete("transactions", id);
  if (prev) {
    await appendAudit({
      action: "delete",
      transactionId: id,
      summary: `Deleted ${prev.date} ${prev.description || "(blank)"} ${formatCents(amountCentsOf(prev))}`,
    });
  }
  return touchSaved();
}

export async function deleteTransactions(ids: readonly string[]): Promise<string> {
  if (!ids.length) return touchSaved();
  const db = await getDb();
  const tx = db.transaction("transactions", "readwrite");
  const existing = await Promise.all(ids.map((id) => tx.store.get(id)));
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
  const n = existing.filter(Boolean).length;
  if (n) await appendAudit({ action: "delete", summary: `Deleted ${n} transaction${n === 1 ? "" : "s"}` });
  return touchSaved();
}

export async function saveTransaction(t: Transaction): Promise<string> {
  const db = await getDb();
  const next = normalizeTransaction(t);
  const prev = await db.get("transactions", next.id);
  await db.put("transactions", next);
  const summary = diffSummary(prev ? normalizeTransaction(prev) : undefined, next);
  if (summary) {
    await appendAudit({
      action: prev ? "update" : "create",
      transactionId: next.id,
      summary,
    });
  }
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
    (t) => !t.demo && isLegacyPlaceholderStub(t),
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
  const blanks = all.filter((t) => !t.demo && isLegacyPlaceholderStub(t));
  return {
    demoRemoved: legacy.length,
    blanksRemoved: blanks.length,
    ids: [...legacy, ...blanks].map((t) => t.id),
  };
}


export async function putStatement(s: StoredStatement): Promise<void> {
  const db = await getDb();
  await db.put("statements", s);
  await touchSaved();
}

export async function getStatement(id: string): Promise<StoredStatement | undefined> {
  const db = await getDb();
  return db.get("statements", id);
}

export async function listStatements(): Promise<StoredStatement[]> {
  const db = await getDb();
  return db.getAll("statements");
}

export async function deleteStatement(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("statements", id);
  await touchSaved();
}

export async function updateStatementRetained(id: string, retained: boolean): Promise<void> {
  const db = await getDb();
  const existing = await db.get("statements", id);
  if (!existing) return;
  if (retained) {
    await db.put("statements", { ...existing, retained: true });
  } else {
    // Drop blob bytes when user opts out of keeping the file; keep metadata.
    const { blob: _drop, ...rest } = existing;
    await db.put("statements", { ...rest, retained: false, blob: undefined });
  }
  await touchSaved();
}

/** Insert-or-update many rows in one IndexedDB transaction (import commit, bulk edit). */
export async function upsertTransactions(rows: Transaction[], auditSummary?: string): Promise<string> {
  const db = await getDb();
  const tx = db.transaction("transactions", "readwrite");
  await Promise.all([...rows.map((r) => tx.store.put(normalizeTransaction(r))), tx.done]);
  if (auditSummary) await appendAudit({ action: "import", summary: auditSummary });
  return touchSaved();
}

export async function listCategories(): Promise<Category[]> {
  return (await getDb()).getAll("categories");
}
export async function listRules(): Promise<Rule[]> {
  return (await getDb()).getAll("rules");
}

/** Keep-original-statement toggle. Default off. Turning it off drops stored originals now. */
export async function getKeepOriginals(): Promise<boolean> {
  const row = (await (await getDb()).get("meta", "keepOriginals")) as { value?: unknown } | undefined;
  return row?.value === true;
}
export async function setKeepOriginals(on: boolean): Promise<void> {
  const db = await getDb();
  await db.put("meta", { key: "keepOriginals", value: on });
  if (on) return;
  const all = await db.getAll("statements");
  const tx = db.transaction("statements", "readwrite");
  await Promise.all([...all.map((st) => tx.store.put({ ...st, retained: false, blob: undefined })), tx.done]);
}

export const BACKUP_FORMAT = "statement-desk-data";
export type BackupData = {
  format: typeof BACKUP_FORMAT;
  v: 1 | 2;
  exportedAt: string;
  transactions: Transaction[];
  categories: Category[];
  rules: Rule[];
  audit?: AuditEntry[];
};

function isBackup(data: BackupData): boolean {
  return data?.format === BACKUP_FORMAT
    && (data.v === 1 || data.v === 2)
    && Array.isArray(data.transactions)
    && Array.isArray(data.categories)
    && Array.isArray(data.rules);
}

/** Plain JSON snapshot of the user's data (no statement blobs). Wrap with encryptBackup to protect it. */
export async function exportBackupData(): Promise<BackupData> {
  const db = await getDb();
  const [transactions, categories, rules, audit] = await Promise.all([
    db.getAll("transactions"), db.getAll("categories"), db.getAll("rules"), db.getAll("audit")]);
  return {
    format: BACKUP_FORMAT,
    v: 2,
    exportedAt: new Date().toISOString(),
    transactions: transactions.map(normalizeTransaction),
    categories,
    rules,
    audit,
  };
}

/** Restore a snapshot, replacing current rows atomically. Validates shape before touching data. */
export async function importBackupData(data: BackupData): Promise<string> {
  if (!isBackup(data)) throw new Error("Not a Statement Desk backup");
  const db = await getDb();
  const stores = ["transactions", "categories", "rules", "audit"] as const;
  const tx = db.transaction([...stores], "readwrite");
  const ops: Promise<unknown>[] = [];
  for (const s of stores) ops.push(tx.objectStore(s).clear());
  for (const r of data.transactions) ops.push(tx.objectStore("transactions").put(normalizeTransaction(r)));
  for (const r of data.categories) ops.push(tx.objectStore("categories").put(r));
  for (const r of data.rules) ops.push(tx.objectStore("rules").put(r));
  for (const r of data.audit ?? []) ops.push(tx.objectStore("audit").put(r));
  await Promise.all([...ops, tx.done]);
  await appendAudit({
    action: "restore",
    summary: `Restored backup from ${data.exportedAt} (${data.transactions.length} transactions)`,
  });
  return touchSaved();
}
