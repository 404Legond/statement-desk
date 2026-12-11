import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { DEFAULT_CATEGORIES } from "../categories/defaults";
import { calendarDate, isValidIsoDate } from "../import/dates";
import { amountCentsOf, centsToNumber, formatCents, readCents } from "../money";
import type { AppMeta, AuditEntry, Category, Rule, Transaction, TransactionType } from "../types";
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
  await neutralizePresetTaxDefaults();
}

export function normalizeTransaction(t: Transaction): Transaction {
  const read = readCents(t);
  const date = typeof t.date === "string" ? calendarDate(t.date) : t.date;
  return {
    ...t,
    date,
    amountCents: read.cents,
    amount: centsToNumber(read.cents),
    needsReview: t.needsReview || read.unreadable,
  };
}

const BUILTIN_IDS = new Set([
  "paycheck", "deposit", "refund", "food", "groceries", "rent", "utilities",
  "subscriptions", "transportation", "shopping", "entertainment", "fees", "transfers",
]);

/** Drop the old business-deductible presets so rows stay unspecified until the user marks them. */
export async function neutralizePresetTaxDefaults(): Promise<void> {
  const db = await getDb();
  const flag = await db.get("meta", "tax-defaults-v3");
  if (flag) return;
  const cats = await db.getAll("categories");
  const tx = db.transaction("categories", "readwrite");
  for (const cat of cats) {
    if (!BUILTIN_IDS.has(cat.id)) continue;
    const next: Category = { ...cat };
    delete next.defaultTreatment;
    delete next.deductible;
    if (cat.id === "transfers") next.taxLine = "transfer";
    else delete next.taxLine;
    await tx.store.put(next);
  }
  await tx.done;
  await db.put("meta", { key: "tax-defaults-v3", value: true });
}

/** Rewrite category display names to ids and strip time from dates. */
export async function migrateLegacyTransactions(): Promise<number> {
  const db = await getDb();
  const [cats, rows] = await Promise.all([db.getAll("categories"), db.getAll("transactions")]);
  const byName = new Map(cats.map((c) => [c.name.toLowerCase(), c.id]));
  const changed: Transaction[] = [];
  for (const row of rows) {
    let category = row.category;
    if (category && !cats.some((c) => c.id === category)) {
      const id = byName.get(category.toLowerCase());
      if (id) category = id;
    }
    const date = typeof row.date === "string" ? calendarDate(row.date) : row.date;
    if (category !== row.category || date !== row.date) {
      changed.push(normalizeTransaction({ ...row, category, date }));
    }
  }
  if (!changed.length) return 0;
  const tx = db.transaction("transactions", "readwrite");
  await Promise.all([...changed.map((row) => tx.store.put(row)), tx.done]);
  return changed.length;
}

const TOMBSTONE_KEY = "deleted-import-keys";

export async function listDeletedImportKeys(): Promise<string[]> {
  const row = (await (await getDb()).get("meta", TOMBSTONE_KEY)) as { value?: unknown } | undefined;
  return Array.isArray(row?.value) ? row.value.filter((k): k is string => typeof k === "string") : [];
}

export async function rememberDeletedImportKeys(keys: readonly string[]): Promise<void> {
  const fresh = keys.filter(Boolean);
  if (!fresh.length) return;
  const db = await getDb();
  const existing = await listDeletedImportKeys();
  const merged = [...new Set([...existing, ...fresh])].slice(-5000);
  await db.put("meta", { key: TOMBSTONE_KEY, value: merged });
}

export function clearBrowserSettings(): void {
  try {
    const drop: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith("sd.") || key.startsWith("sd-"))) drop.push(key);
    }
    for (const key of drop) localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

const TYPES = new Set<TransactionType>(["income", "expenditure"]);

export function validateBackupData(data: BackupData): string[] {
  const problems: string[] = [];
  if (!isBackup(data)) {
    problems.push("Not a Statement Desk backup");
    return problems;
  }
  data.transactions.forEach((row, index) => {
    const label = `Transaction ${index + 1}`;
    if (!row || typeof row !== "object") {
      problems.push(`${label} is missing`);
      return;
    }
    if (typeof row.id !== "string" || !row.id) problems.push(`${label} has no id`);
    if (!TYPES.has(row.type)) problems.push(`${label} has type “${String(row.type)}”`);
    const day = typeof row.date === "string" ? calendarDate(row.date) : "";
    if (!isValidIsoDate(day)) problems.push(`${label} has date “${String(row.date)}”`);
    if (readCents(row).unreadable) problems.push(`${label} has amount “${String(row.amount ?? row.amountCents)}”`);
  });
  data.categories.forEach((cat, index) => {
    if (!cat || typeof cat.id !== "string" || !cat.id || typeof cat.name !== "string") {
      problems.push(`Category ${index + 1} is incomplete`);
    }
  });
  data.rules.forEach((rule, index) => {
    if (!rule || typeof rule.id !== "string" || typeof rule.pattern !== "string") {
      problems.push(`Rule ${index + 1} is incomplete`);
    }
  });
  return problems;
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
  clearBrowserSettings();
  await appendAudit({ action: "erase", summary: "Erased all local Statement Desk data" });
}

export async function deleteTransaction(id: string): Promise<string> {
  const db = await getDb();
  const prev = await db.get("transactions", id);
  await db.delete("transactions", id);
  if (prev) {
    if (prev.importKey) await rememberDeletedImportKeys([prev.importKey]);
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
  await rememberDeletedImportKeys(existing.flatMap((row) => (row?.importKey ? [row.importKey] : [])));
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
  profile?: { displayName: string; workspaceName: string };
  statements?: Array<Omit<StoredStatement, "blob"> & { blobBase64?: string }>;
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0));
}

function isBackup(data: BackupData): boolean {
  return data?.format === BACKUP_FORMAT
    && (data.v === 1 || data.v === 2)
    && Array.isArray(data.transactions)
    && Array.isArray(data.categories)
    && Array.isArray(data.rules);
}

/** Plain JSON snapshot of the user's data, including retained original statements. */
export async function exportBackupData(): Promise<BackupData> {
  const db = await getDb();
  const [transactions, categories, rules, audit, storedStatements] = await Promise.all([
    db.getAll("transactions"), db.getAll("categories"), db.getAll("rules"), db.getAll("audit"), db.getAll("statements")]);
  const statements = await Promise.all(storedStatements.map(async (statement) => ({
    ...statement,
    blob: undefined,
    blobBase64: statement.blob ? bytesToBase64(new Uint8Array(await statement.blob.arrayBuffer())) : undefined,
  })));
  return {
    format: BACKUP_FORMAT,
    v: 2,
    exportedAt: new Date().toISOString(),
    transactions: transactions.map(normalizeTransaction),
    categories,
    rules,
    audit,
    statements,
  };
}

/** Restore a snapshot, replacing current rows atomically. Validates shape before touching data. */
export async function importBackupData(data: BackupData): Promise<string> {
  const problems = validateBackupData(data);
  if (problems.length) throw new Error(problems.slice(0, 8).join("; "));
  const normalized = data.transactions.map((row) => normalizeTransaction({ ...row, date: calendarDate(row.date) }));
  const db = await getDb();
  const existingStatements = await db.getAll("statements");
  const tx = db.transaction(["transactions", "categories", "rules", "statements"], "readwrite");
  try {
    await tx.objectStore("transactions").clear();
    await tx.objectStore("categories").clear();
    await tx.objectStore("rules").clear();
    for (const row of normalized) await tx.objectStore("transactions").put(row);
    for (const row of data.categories) await tx.objectStore("categories").put(row);
    for (const row of data.rules) await tx.objectStore("rules").put(row);
    if (data.statements) {
      await tx.objectStore("statements").clear();
      for (const statement of data.statements) {
        const { blobBase64, ...meta } = statement;
        await tx.objectStore("statements").put({
          ...meta,
          blob: blobBase64 ? new Blob([base64ToBytes(blobBase64).buffer as ArrayBuffer], { type: meta.mimeType }) : undefined,
        });
      }
    } else {
      const referenced = new Set(normalized.map((row) => row.sourceStatementId).filter((id): id is string => Boolean(id)));
      for (const statement of existingStatements) {
        if (!referenced.has(statement.id)) await tx.objectStore("statements").delete(statement.id);
      }
    }
    await tx.done;
  } catch (error) {
    try { tx.abort(); } catch { /* already finished */ }
    throw error instanceof Error ? error : new Error("Restore failed. Your current data was not changed.");
  }
  await appendAudit({
    action: "restore",
    summary: `Restored backup from ${data.exportedAt} (${normalized.length} transactions)`,
  });
  return touchSaved();
}
