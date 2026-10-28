import { useCallback, useEffect, useMemo, useState } from "react";
import { listTransactions } from "../storage/db";
import type { Category, Rule, RuleMatchField, Transaction } from "../types";
import s from "../styles/PanelPage.module.css";
import styles from "./CategoriesPanel.module.css";
import { STARTER_RULE_TEMPLATES } from "./defaults";
import {
  addCategory,
  addRule,
  applyRules,
  deleteCategory,
  deleteRule,
  matchRule,
  moveRule,
  previewRules,
  renameCategory,
  setCategoryKind,
  setCategoryTax,
  updateRule,
} from "./rules";
import { TAX_LINES } from "../tax/lines";
import { loadCategories, loadRules, saveCategories, saveRules, saveTransactions } from "./store";

const KIND_LABEL: Record<Category["kind"], string> = {
  income: "Income",
  expenditure: "Expense",
  either: "Either",
};

const FIELD_LABEL: Record<RuleMatchField, string> = {
  any: "Any field",
  description: "Description",
  merchant: "Merchant",
};

function taxLineTitle(id: string | undefined): string {
  const line = TAX_LINES.find((item) => item.id === id);
  return line ? `${line.form} ${line.line} — ${line.label}` : "Tax line";
}

type Props = { onSaved?: (iso: string) => void; onDataChange?: () => void };

/** Live categories + suggest-only rules. Never overwrites a set category. */
export function CategoriesPanel({ onSaved, onDataChange }: Props) {
  const [cats, setCats] = useState<Category[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [newCat, setNewCat] = useState("");
  const [newKind, setNewKind] = useState<Category["kind"]>("expenditure");
  const [newPattern, setNewPattern] = useState("");
  const [newField, setNewField] = useState<RuleMatchField>("any");
  const [newRuleCat, setNewRuleCat] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [test, setTest] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const [c, r, t] = await Promise.all([loadCategories(), loadRules(), listTransactions()]);
      setCats(c);
      setRules(r);
      setTxs(t);
      setNewRuleCat(c.find((x) => x.kind !== "income")?.id ?? c[0]?.id ?? "");
      setReady(true);
    })();
  }, []);

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of txs) m.set(t.category, (m.get(t.category) ?? 0) + 1);
    return m;
  }, [txs]);
  const uncategorized = usage.get("") ?? 0;
  const nameOf = (id: string) => cats.find((c) => c.id === id)?.name ?? "(deleted)";
  const enabledCount = rules.filter((r) => r.enabled).length;
  const preview = useMemo(() => previewRules(txs, rules, cats), [txs, rules, cats]);
  const willFill = [...preview.values()].reduce((a, b) => a + b, 0);

  const unusedTemplates = useMemo(() => {
    return STARTER_RULE_TEMPLATES.filter(
      (t) =>
        cats.some((c) => c.id === t.category) &&
        !rules.some(
          (r) =>
            r.pattern.toLowerCase() === t.pattern.toLowerCase() &&
            r.category === t.category &&
            r.matchField === t.matchField,
        ),
    );
  }, [cats, rules]);

  const run = useCallback(
    async (fn: () => Promise<string | void>) => {
      setError(null);
      try {
        const iso = await fn();
        if (iso) onSaved?.(iso);
        onDataChange?.();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [onSaved, onDataChange],
  );

  const commitCats = (next: Category[]) =>
    run(async () => {
      setCats(next);
      return saveCategories(next);
    });
  const commitRules = (next: Rule[]) =>
    run(async () => {
      setRules(next);
      return saveRules(next);
    });

  const onAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const next = addCategory(cats, newCat, newKind);
      setCats(next);
      setNewCat("");
      if (!newRuleCat) setNewRuleCat(next[next.length - 1]?.id ?? "");
      return saveCategories(next);
    });
  };

  const onRename = (id: string, value: string) =>
    run(async () => {
      setEditing(null);
      if (value.trim() === nameOf(id)) return;
      const next = renameCategory(cats, id, value);
      setCats(next);
      return saveCategories(next);
    });

  const onDeleteCat = (c: Category) => {
    const n = usage.get(c.id) ?? 0;
    const rn = rules.filter((r) => r.category === c.id).length;
    if (
      !window.confirm(
        `Delete "${c.name}"? ${n} row(s) become uncategorized and Needs review; ${rn} rule(s) are removed.`,
      )
    ) {
      return;
    }
    run(async () => {
      const r = deleteCategory(cats, rules, txs, c.id);
      setCats(r.categories);
      setRules(r.rules);
      setTxs(txs.map((t) => r.changed.find((x) => x.id === t.id) ?? t));
      await saveCategories(r.categories);
      const iso = await saveRules(r.rules);
      await saveTransactions(r.changed);
      return iso;
    });
  };

  const onAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const next = addRule(rules, cats, newPattern, newRuleCat, { matchField: newField });
      setRules(next);
      setNewPattern("");
      return saveRules(next);
    });
  };

  const onAddTemplate = (t: (typeof STARTER_RULE_TEMPLATES)[number]) =>
    run(async () => {
      const next = addRule(rules, cats, t.pattern, t.category, {
        matchField: t.matchField,
        enabled: t.enabled,
      });
      setRules(next);
      return saveRules(next);
    });

  const onApply = () =>
    run(async () => {
      const changed = applyRules(txs, rules, cats);
      setTxs(txs.map((t) => changed.find((x) => x.id === t.id) ?? t));
      await saveTransactions(changed);
      setStatus(
        changed.length
          ? `Categorized ${changed.length} uncategorized row(s). Rows that already had a category were left alone.`
          : "No uncategorized rows matched a rule.",
      );
      return new Date().toISOString();
    });

  const testHit = test.trim()
    ? (["expenditure", "income"] as const).map(
        (type) => [type, matchRule({ description: test, type }, rules, cats)] as const,
      )
    : [];

  return (
    <div className={`${s.page} ${styles.layout}`}>
      <header className={s.header}>
        <p className={s.muted}>
          {ready
            ? `${cats.length} categories · ${enabledCount} active rules · ${uncategorized} uncategorized`
            : "Loading…"}
        </p>
        <button
          type="button"
          className={styles.primary}
          onClick={onApply}
          disabled={!ready || !willFill}
        >
          {willFill ? `Apply rules · fills ${willFill} of ${uncategorized}` : `No matches in ${uncategorized} uncategorized`}
        </button>
      </header>

      {error && (
        <div role="alert" className={styles.error} style={{ gridColumn: "1 / -1" }}>
          {error}
        </div>
      )}
      {status && (
        <div role="status" className={styles.status} style={{ gridColumn: "1 / -1" }}>
          {status}
        </div>
      )}

      <div className={`${s.main} ${styles.section}`}>
        <section className={`${s.card} ${styles.rulesCard}`} aria-label="Rules">
          <h3>Rules · first match wins</h3>
          {!ready ? (
            <p className={s.muted}>Loading…</p>
          ) : rules.length === 0 ? (
            <div className={s.empty}>
              <strong>No rules yet</strong>
              <p className={s.muted}>
                Add a pattern below (contains or glob like “UBER*” → Transportation). Nothing is guessed without a
                rule.
              </p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.num}>#</th>
                    <th>On</th>
                    <th>Pattern</th>
                    <th>Match</th>
                    <th>Category</th>
                    <th className={styles.num} title="Uncategorized rows this rule would fill now">Fills</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rules.map((r, i) => (
                    <tr key={r.id} className={r.enabled ? undefined : styles.disabledRow}>
                      <td className={styles.num}>{i + 1}</td>
                      <td>
                        <input
                          type="checkbox"
                          checked={r.enabled}
                          aria-label={`Enable rule ${i + 1}`}
                          onChange={(e) => commitRules(updateRule(rules, r.id, { enabled: e.target.checked }))}
                        />
                      </td>
                      <td>
                        <input
                          className={styles.cellInput}
                          defaultValue={r.pattern}
                          aria-label={`Rule ${i + 1} pattern`}
                          onBlur={(e) => {
                            const v = e.target.value.trim();
                            if (v && v !== r.pattern) commitRules(updateRule(rules, r.id, { pattern: v }));
                            else e.target.value = r.pattern;
                          }}
                        />
                      </td>
                      <td>
                        <select
                          className={styles.select}
                          value={r.matchField}
                          aria-label={`Rule ${i + 1} match field`}
                          onChange={(e) =>
                            commitRules(updateRule(rules, r.id, { matchField: e.target.value as RuleMatchField }))
                          }
                        >
                          {(Object.keys(FIELD_LABEL) as RuleMatchField[]).map((k) => (
                            <option key={k} value={k}>
                              {FIELD_LABEL[k]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select
                          className={styles.select}
                          value={r.category}
                          aria-label={`Rule ${i + 1} category`}
                          onChange={(e) => commitRules(updateRule(rules, r.id, { category: e.target.value }))}
                        >
                          {cats.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className={styles.num}>{r.enabled ? (preview.get(r.id) ?? 0) : "—"}</td>
                      <td className={styles.actions}>
                        <button
                          type="button"
                          className={styles.icon}
                          disabled={i === 0}
                          onClick={() => commitRules(moveRule(rules, r.id, -1))}
                          aria-label={`Move rule ${i + 1} up`}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className={styles.icon}
                          disabled={i === rules.length - 1}
                          onClick={() => commitRules(moveRule(rules, r.id, 1))}
                          aria-label={`Move rule ${i + 1} down`}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className={styles.danger}
                          onClick={() => commitRules(deleteRule(rules, r.id))}
                          aria-label={`Delete rule ${i + 1}`}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <form className={styles.toolbar} onSubmit={onAddRule}>
            <input
              className={styles.input}
              placeholder='Pattern, e.g. "NETFLIX" or "UBER*"'
              value={newPattern}
              onChange={(e) => setNewPattern(e.target.value)}
              aria-label="Rule pattern"
            />
            <select
              className={styles.select}
              value={newField}
              onChange={(e) => setNewField(e.target.value as RuleMatchField)}
              aria-label="Rule match field"
            >
              {(Object.keys(FIELD_LABEL) as RuleMatchField[]).map((k) => (
                <option key={k} value={k}>
                  {FIELD_LABEL[k]}
                </option>
              ))}
            </select>
            <select
              className={styles.select}
              value={newRuleCat}
              onChange={(e) => setNewRuleCat(e.target.value)}
              aria-label="Rule category"
            >
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="submit" className={styles.btn} disabled={!newPattern.trim() || !newRuleCat}>
              Add rule
            </button>
          </form>

          {unusedTemplates.length > 0 && (
            <div className={styles.templates} aria-label="Starter rule templates">
              <span className={styles.templatesLabel}>Quick add:</span>
              {unusedTemplates.map((t) => (
                <button
                  key={`${t.pattern}-${t.category}-${t.matchField}`}
                  type="button"
                  className={styles.chip}
                  onClick={() => onAddTemplate(t)}
                >
                  {t.pattern} → {nameOf(t.category)}
                </button>
              ))}
            </div>
          )}

          <div className={styles.tester}>
            <input
              className={styles.input}
              placeholder="Test a description"
              value={test}
              onChange={(e) => setTest(e.target.value)}
              aria-label="Test a description"
            />
            {testHit.map(([type, hit]) => (
              <span key={type} className={styles.hit}>
                {type === "income" ? "As income" : "As expense"}:{" "}
                <strong>{hit ? `${nameOf(hit.category)} · rule ${rules.indexOf(hit) + 1}` : "no match"}</strong>
              </span>
            ))}
          </div>
        </section>
      </div>

      <aside className={`${s.side} ${styles.section}`}>
        <section className={s.card} aria-label="Categories">
          <h3>Categories ({cats.length})</h3>
          <div className={styles.catHead} aria-hidden>
            <span>Name</span>
            <span>Kind</span>
            <span>Tax line</span>
            <span>Default</span>
            <span />
            <span />
          </div>
          <ul className={styles.catList}>
            {cats.map((c) => (
              <li key={c.id} className={styles.catRow}>
                {editing?.id === c.id ? (
                  <input
                    autoFocus
                    className={styles.cellInput}
                    value={editing.name}
                    aria-label={`Rename ${c.name}`}
                    onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                    onBlur={() => onRename(c.id, editing.name)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onRename(c.id, editing.name);
                      if (e.key === "Escape") setEditing(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className={`${styles.link} ${styles.name}`}
                    title={c.name}
                    onClick={() => setEditing({ id: c.id, name: c.name })}
                  >
                    {c.name}
                  </button>
                )}
                <select
                  className={styles.select}
                  value={c.kind}
                  aria-label={`Type for ${c.name}`}
                  onChange={(e) => commitCats(setCategoryKind(cats, c.id, e.target.value as Category["kind"]))}
                >
                  {Object.entries(KIND_LABEL).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
                <select
                  className={styles.select}
                  value={c.taxLine ?? ""}
                  aria-label={`Tax line for ${c.name}`}
                  title={taxLineTitle(c.taxLine)}
                  onChange={(e) => commitCats(setCategoryTax(cats, c.id, { taxLine: e.target.value || undefined }))}
                >
                  <option value="">Tax line…</option>
                  {TAX_LINES.filter((line) => line.id !== "unmapped").map((line) => (
                    <option key={line.id} value={line.id}>{line.form} {line.line} — {line.label}</option>
                  ))}
                </select>
                <select
                  className={styles.select}
                  value={c.defaultTreatment ?? ""}
                  aria-label={`Personal or business for ${c.name}`}
                  onChange={(e) => {
                    const value = e.target.value;
                    commitCats(setCategoryTax(cats, c.id, {
                      defaultTreatment: value === "business" || value === "personal" ? value : undefined,
                    }));
                  }}
                >
                  <option value="">Unspecified</option>
                  <option value="business">Business</option>
                  <option value="personal">Personal</option>
                </select>
                <span className={styles.num}>{usage.get(c.id) ?? 0}</span>
                <button type="button" className={styles.danger} onClick={() => onDeleteCat(c)} aria-label={`Delete ${c.name}`}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
          <form className={styles.toolbar} onSubmit={onAddCategory}>
            <input
              className={styles.input}
              placeholder="New category"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              aria-label="New category name"
            />
            <select
              className={styles.select}
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as Category["kind"])}
              aria-label="New category type"
            >
              {Object.entries(KIND_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <button type="submit" className={styles.btn} disabled={!newCat.trim()}>
              Add
            </button>
          </form>
        </section>

        <section className={`${s.card} ${s.grow}`} aria-label="How rules work">
          <h3>How rules work</h3>
          <ol className={s.steps}>
            <li>Patterns are case-insensitive contains, or a simple glob with * and ?.</li>
            <li>Match field can be description, merchant, or either. Disabled rules are skipped.</li>
            <li>Earlier rules win. Category kind must fit the row (income / expense / either).</li>
            <li>Apply only fills empty categories and clears Needs review — never overwrites your choice.</li>
          </ol>
        </section>
      </aside>
    </div>
  );
}
