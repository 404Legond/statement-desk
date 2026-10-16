import type { CategorizationRule, Category, Transaction } from "../types";

/** Pure category + rule logic. No I/O; storage lives in ./store.ts. */

export const UNCATEGORIZED = "";

export function slugId(name: string, taken: Iterable<string>): string {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "category";
  const used = new Set(taken);
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  return id;
}

function cleanName(name: string): string {
  const n = name.trim().replace(/\s+/g, " ");
  if (!n) throw new Error("Category name can't be empty");
  if (n.length > 60) throw new Error("Category name is too long");
  return n;
}

function assertUnique(cats: Category[], name: string, exceptId?: string) {
  const key = name.toLowerCase();
  if (cats.some((c) => c.id !== exceptId && c.name.toLowerCase() === key)) {
    throw new Error(`A category named "${name}" already exists`);
  }
}

export function addCategory(cats: Category[], name: string, kind: Category["kind"] = "either"): Category[] {
  const n = cleanName(name);
  assertUnique(cats, n);
  return [...cats, { id: slugId(n, cats.map((c) => c.id)), name: n, kind }];
}

/** Renaming keeps the id, so transactions and rules stay linked. */
export function renameCategory(cats: Category[], id: string, name: string): Category[] {
  const n = cleanName(name);
  assertUnique(cats, n, id);
  if (!cats.some((c) => c.id === id)) throw new Error("Unknown category");
  return cats.map((c) => (c.id === id ? { ...c, name: n } : c));
}

export function setCategoryKind(cats: Category[], id: string, kind: Category["kind"]): Category[] {
  return cats.map((c) => (c.id === id ? { ...c, kind } : c));
}

/** Deleting a category drops its rules and clears it from transactions (which then need review). */
export function deleteCategory(
  cats: Category[], rules: CategorizationRule[], txs: Transaction[], id: string,
): { categories: Category[]; rules: CategorizationRule[]; changed: Transaction[] } {
  const changed = txs
    .filter((t) => t.category === id)
    .map((t) => ({ ...t, category: UNCATEGORIZED, needsReview: true, updatedAt: new Date().toISOString() }));
  return {
    categories: cats.filter((c) => c.id !== id),
    rules: rules.filter((r) => r.categoryId !== id),
    changed,
  };
}

export function addRule(rules: CategorizationRule[], cats: Category[], match: string, categoryId: string): CategorizationRule[] {
  const m = match.trim();
  if (!m) throw new Error("Rule text can't be empty");
  if (!cats.some((c) => c.id === categoryId)) throw new Error("Unknown category");
  if (rules.some((r) => r.match.toLowerCase() === m.toLowerCase() && r.categoryId === categoryId)) {
    throw new Error("That rule already exists");
  }
  return [...rules, { id: slugId(`rule-${m}`, rules.map((r) => r.id)), match: m, categoryId }];
}

export function updateRule(rules: CategorizationRule[], id: string, patch: Partial<Omit<CategorizationRule, "id">>): CategorizationRule[] {
  return rules.map((r) => (r.id === id ? { ...r, ...patch, match: (patch.match ?? r.match).trim() } : r));
}

export function deleteRule(rules: CategorizationRule[], id: string): CategorizationRule[] {
  return rules.filter((r) => r.id !== id);
}

/** Moves a rule up or down; earlier rules win. */
export function moveRule(rules: CategorizationRule[], id: string, dir: -1 | 1): CategorizationRule[] {
  const i = rules.findIndex((r) => r.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= rules.length) return rules;
  const out = [...rules];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** First matching rule (case-insensitive "description contains"), skipping rules whose
 * category kind doesn't fit the transaction type. */
export function matchRule(
  t: Pick<Transaction, "description" | "type">, rules: CategorizationRule[], cats: Category[],
): CategorizationRule | undefined {
  const d = norm(t.description);
  const kind = new Map(cats.map((c) => [c.id, c.kind]));
  return rules.find((r) => {
    const k = kind.get(r.categoryId);
    return k !== undefined && (k === "either" || k === t.type) && norm(r.match) !== "" && d.includes(norm(r.match));
  });
}

/** Suggest-only: fills a category only when the row has none, never overwrites the user's
 * choice. Rows with no match stay uncategorized. Returns the rows that changed. */
export function applyRules(txs: Transaction[], rules: CategorizationRule[], cats: Category[]): Transaction[] {
  const out: Transaction[] = [];
  for (const t of txs) {
    if (t.category && t.category !== UNCATEGORIZED) continue;
    const r = matchRule(t, rules, cats);
    if (r) out.push({ ...t, category: r.categoryId, updatedAt: new Date().toISOString() });
  }
  return out;
}
