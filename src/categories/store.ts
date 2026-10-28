import { getDb, normalizeTransaction, recordAudit, touchSaved } from "../storage/db";
import type { Category, Rule, RuleMatchField, Transaction } from "../types";

/** IndexedDB persistence for categories and rules. Rule order is kept in meta "rule-order". */

const MATCH_FIELDS = new Set<RuleMatchField>(["description", "merchant", "any"]);

/** Normalize legacy {match, categoryId} shapes and fill defaults. */
export function normalizeRule(raw: unknown): Rule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : "";
  if (!id) return null;
  const pattern =
    typeof r.pattern === "string"
      ? r.pattern
      : typeof r.match === "string"
        ? r.match
        : "";
  const category =
    typeof r.category === "string"
      ? r.category
      : typeof r.categoryId === "string"
        ? r.categoryId
        : "";
  if (!pattern.trim() || !category) return null;
  const matchField: RuleMatchField = MATCH_FIELDS.has(r.matchField as RuleMatchField)
    ? (r.matchField as RuleMatchField)
    : "any";
  const enabled = typeof r.enabled === "boolean" ? r.enabled : true;
  return { id, pattern, matchField, category, enabled };
}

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

export async function loadRules(): Promise<Rule[]> {
  const db = await getDb();
  const raw = await db.getAll("rules");
  const rules = raw.map(normalizeRule).filter((r): r is Rule => r !== null);
  const order = (await db.get("meta", "rule-order")) as { key: string; value: string[] } | undefined;
  const pos = new Map((order?.value ?? []).map((id, i) => [id, i]));
  return rules.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
}

export async function saveRules(rules: Rule[]): Promise<string> {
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
  await Promise.all([...txs.map((t) => tx.store.put(normalizeTransaction(t))), tx.done]);
  await touchSaved();
  if (txs.length) {
    await recordAudit({
      action: "categorize",
      summary: `Updated ${txs.length} transaction${txs.length === 1 ? "" : "s"} from categories or rules`,
    });
  }
}
