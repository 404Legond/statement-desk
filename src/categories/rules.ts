import type { Category, Rule, RuleMatchField, Transaction } from "../types";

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

export function setCategoryTax(
  cats: Category[],
  id: string,
  patch: Partial<Pick<Category, "taxLine" | "defaultTreatment" | "deductible">>,
): Category[] {
  return cats.map((c) => {
    if (c.id !== id) return c;
    const next: Category = { ...c, ...patch };
    if (patch.taxLine === undefined) delete next.taxLine;
    if (patch.defaultTreatment === undefined) delete next.defaultTreatment;
    return next;
  });
}

/** Deleting a category drops its rules and clears it from transactions (which then need review). */
export function deleteCategory(
  cats: Category[],
  rules: Rule[],
  txs: Transaction[],
  id: string,
): { categories: Category[]; rules: Rule[]; changed: Transaction[] } {
  const changed = txs
    .filter((t) => t.category === id)
    .map((t) => ({ ...t, category: UNCATEGORIZED, needsReview: true, updatedAt: new Date().toISOString() }));
  return {
    categories: cats.filter((c) => c.id !== id),
    rules: rules.filter((r) => r.category !== id),
    changed,
  };
}

export type AddRuleOpts = {
  matchField?: RuleMatchField;
  enabled?: boolean;
};

export function addRule(
  rules: Rule[],
  cats: Category[],
  pattern: string,
  category: string,
  opts: AddRuleOpts = {},
): Rule[] {
  const p = pattern.trim();
  if (!p) throw new Error("Rule pattern can't be empty");
  if (!cats.some((c) => c.id === category)) throw new Error("Unknown category");
  const matchField: RuleMatchField = opts.matchField ?? "any";
  const enabled = opts.enabled ?? true;
  if (
    rules.some(
      (r) =>
        r.pattern.toLowerCase() === p.toLowerCase() &&
        r.category === category &&
        r.matchField === matchField,
    )
  ) {
    throw new Error("That rule already exists");
  }
  return [
    ...rules,
    {
      id: slugId(`rule-${p}`, rules.map((r) => r.id)),
      pattern: p,
      matchField,
      category,
      enabled,
    },
  ];
}

export function updateRule(rules: Rule[], id: string, patch: Partial<Omit<Rule, "id">>): Rule[] {
  return rules.map((r) => {
    if (r.id !== id) return r;
    const next = { ...r, ...patch };
    if (patch.pattern !== undefined) next.pattern = patch.pattern.trim();
    return next;
  });
}

export function deleteRule(rules: Rule[], id: string): Rule[] {
  return rules.filter((r) => r.id !== id);
}

/** Moves a rule up or down; earlier rules win. */
export function moveRule(rules: Rule[], id: string, dir: -1 | 1): Rule[] {
  const i = rules.findIndex((r) => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= rules.length) return rules;
  const out = [...rules];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Case-insensitive contains, or simple glob (`*` / `?`) against the whole string. */
export function patternMatches(haystack: string, pattern: string): boolean {
  const h = norm(haystack);
  const p = norm(pattern);
  if (!p || !h) return false;
  if (p.includes("*") || p.includes("?")) {
    const escaped = p
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*")
      .replace(/\?/g, ".");
    return new RegExp(`^${escaped}$`, "i").test(h);
  }
  return h.includes(p);
}

function fieldsFor(t: Pick<Transaction, "description" | "merchant">, field: RuleMatchField): string[] {
  const desc = t.description ?? "";
  const merchant = t.merchant?.trim() ? t.merchant : undefined;
  if (field === "description") return [desc];
  if (field === "merchant") return [merchant ?? desc];
  return merchant ? [desc, merchant] : [desc];
}

/** First enabled matching rule (contains or glob), skipping rules whose category kind
 * doesn't fit the transaction type. */
export function matchRule(
  t: Pick<Transaction, "description" | "type" | "merchant">,
  rules: Rule[],
  cats: Category[],
): Rule | undefined {
  const kind = new Map(cats.map((c) => [c.id, c.kind]));
  return rules.find((r) => {
    if (!r.enabled) return false;
    if (!r.pattern.trim()) return false;
    const k = kind.get(r.category);
    if (k === undefined || (k !== "either" && k !== t.type)) return false;
    return fieldsFor(t, r.matchField).some((f) => patternMatches(f, r.pattern));
  });
}

/** Suggest-only: fills a category only when the row has none, never overwrites the user's
 * choice. On match, clears needsReview. Returns the rows that changed. */
export function applyRules(txs: Transaction[], rules: Rule[], cats: Category[]): Transaction[] {
  const out: Transaction[] = [];
  const now = new Date().toISOString();
  for (const t of txs) {
    if (t.category && t.category !== UNCATEGORIZED) continue;
    const r = matchRule(t, rules, cats);
    if (r) out.push({ ...t, category: r.category, needsReview: false, updatedAt: now });
  }
  return out;
}

/** Dry-run of applyRules: how many uncategorized rows each rule would fill (first match wins). */
export function previewRules(txs: Transaction[], rules: Rule[], cats: Category[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of txs) {
    if (t.category && t.category !== UNCATEGORIZED) continue;
    const r = matchRule(t, rules, cats);
    if (r) out.set(r.id, (out.get(r.id) ?? 0) + 1);
  }
  return out;
}
