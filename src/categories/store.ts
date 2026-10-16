import { getDb, touchSaved } from "../storage/db";
import type { CategorizationRule, Category, Transaction } from "../types";

/** IndexedDB persistence for categories and rules. Rule order is kept in meta "rule-order". */

export async function loadCategories(): Promise<Category[]> {
  return (await getDb()).getAll("categories");
}

export async function saveCategories(cats: Category[]): Promise<string> {
  const db = await getDb();
  const tx = db.transaction("categories", "readwrite");
  await tx.store.clear();
  await Promise.all([...cats.map((c) => tx.store.put(c)), tx.done]);
  return touchSaved();
}

export async function loadRules(): Promise<CategorizationRule[]> {
  const db = await getDb();
  const rules = await db.getAll("rules");
  const order = (await db.get("meta", "rule-order")) as { key: string; value: string[] } | undefined;
  const pos = new Map((order?.value ?? []).map((id, i) => [id, i]));
  return rules.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
}

export async function saveRules(rules: CategorizationRule[]): Promise<string> {
  const db = await getDb();
  const tx = db.transaction(["rules", "meta"], "readwrite");
  const store = tx.objectStore("rules");
  await store.clear();
  await Promise.all([
    ...rules.map((r) => store.put(r)),
    tx.objectStore("meta").put({ key: "rule-order", value: rules.map((r) => r.id) }),
    tx.done,
  ]);
  return touchSaved();
}

export async function saveTransactions(txs: Transaction[]): Promise<void> {
  if (!txs.length) return;
  const db = await getDb();
  const tx = db.transaction("transactions", "readwrite");
  await Promise.all([...txs.map((t) => tx.store.put(t)), tx.done]);
  await touchSaved();
}
