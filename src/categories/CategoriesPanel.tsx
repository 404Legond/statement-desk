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
  renameCategory,
  setCategoryKind,
  updateRule,
} from "./rules";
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

type Props = { onSaved?: (iso: string) => void };

/** Live categories + suggest-only rules. Never overwrites a set category. */
export function CategoriesPanel({ onSaved }: Props) {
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
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [onSaved],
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

  /** For each rule: rows it currently wins (first match), and uncategorized rows it would fill. */
  const ruleStats = useMemo(() => {
    const m = new Map<string, { matches: number; fills: number }>();
    for (const r of rules) m.set(r.id, { matches: 0, fills: 0 });
    for (const t of txs) {
      const hit = matchRule(t, rules, cats);
      if (!hit) continue;
      const st = m.get(hit.id)!;
      st.matches++;
      if (!t.category) st.fills++;
    }
    return m;
  }, [rules, txs, cats]);
  const fillable = [...ruleStats.values()].reduce((a, b) => a + b.fills, 0);

  const groups: { kind: Category["kind"]; label: string }[] = [
    { kind: "income", label: "Income" },
    { kind: "expenditure", label: "Expense" },
    { kind: "either", label: "Either" },
  ];

  const fieldWord = (f: RuleMatchField) =>
    f === "any" ? "Description or merchant" : f === "merchant" ? "Merchant" : "Description";

  return (
    <div className={s.page}>
      <header className={`${s.header} ${styles.head}`}>
        <dl className={styles.kpis} aria-label="Summary">
          <div><dt>Categories</dt><dd>{ready ? cats.length : "–"}</dd></div>
          <div><dt>Active rules</dt><dd>{ready ? `${enabledCount}/${rules.length}` : "–"}</dd></div>
          <div className={uncategorized ? styles.kpiWarn : undefined}>
            <dt>Uncategorized rows</dt><dd>{ready ? uncategorized : "–"}</dd>
          </div>
          <div><dt>Rules would fill</dt><dd>{ready ? fillable : "–"}</dd></div>
        </dl>
        <button
          type="button"
          className={styles.primary}
          onClick={onApply}
          disabled={!ready || !fillable}
          title={fillable ? undefined : "No uncategorized rows match an active rule"}
        >
          {fillable ? `Apply rules to ${fillable} row${fillable === 1 ? "" : "s"}` : "Apply rules"}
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

      <div className={s.main}>
        <section className={`${styles.card} ${s.grow}`} aria-label="Rules">
          <div className={styles.cardHead}>
            <h3>Rules</h3>
            <span className={styles.sub}>Run top to bottom. The first match wins, and a category you set is never overwritten.</span>
          </div>

          <form className={styles.addBar} onSubmit={onAddRule} aria-label="New rule">
            <span className={styles.word}>If</span>
            <select
              className={styles.select}
              value={newField}
              onChange={(e) => setNewField(e.target.value as RuleMatchField)}
              aria-label="Rule match field"
            >
              {(Object.keys(FIELD_LABEL) as RuleMatchField[]).map((k) => (
                <option key={k} value={k}>{fieldWord(k)}</option>
              ))}
            </select>
            <span className={styles.word}>contains</span>
            <input
              className={styles.input}
              placeholder='e.g. NETFLIX or UBER*'
              value={newPattern}
              onChange={(e) => setNewPattern(e.target.value)}
              aria-label="Rule pattern"
            />
            <span className={styles.word}>then</span>
            <select
              className={styles.select}
              value={newRuleCat}
              onChange={(e) => setNewRuleCat(e.target.value)}
              aria-label="Rule category"
            >
              {cats.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button type="submit" className={styles.btn} disabled={!newPattern.trim() || !newRuleCat}>
              Add rule
            </button>
          </form>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.num}>Priority</th>
                  <th>Status</th>
                  <th>If</th>
                  <th>Category</th>
                  <th className={styles.num}>Matches</th>
                  <th className={styles.actions}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {!ready && (
                  <tr><td colSpan={6} className={styles.note}>Loading rules…</td></tr>
                )}
                {rules.map((r, i) => {
                  const st = ruleStats.get(r.id) ?? { matches: 0, fills: 0 };
                  return (
                    <tr key={r.id} className={r.enabled ? undefined : styles.disabledRow}>
                      <td className={styles.num}>{i + 1}</td>
                      <td>
                        <label className={styles.toggle}>
                          <input
                            type="checkbox"
                            role="switch"
                            checked={r.enabled}
                            aria-label={`Rule ${i + 1} active`}
                            onChange={(e) => commitRules(updateRule(rules, r.id, { enabled: e.target.checked }))}
                          />
                          <span>{r.enabled ? "Active" : "Off"}</span>
                        </label>
                      </td>
                      <td>
                        <div className={styles.cond}>
                          <select
                            className={styles.selectGhost}
                            value={r.matchField}
                            aria-label={`Rule ${i + 1} match field`}
                            onChange={(e) =>
                              commitRules(updateRule(rules, r.id, { matchField: e.target.value as RuleMatchField }))
                            }
                          >
                            {(Object.keys(FIELD_LABEL) as RuleMatchField[]).map((k) => (
                              <option key={k} value={k}>{FIELD_LABEL[k]}</option>
                            ))}
                          </select>
                          <span className={styles.word}>contains</span>
                          <input
                            className={`${styles.cellInput} ${styles.pattern}`}
                            defaultValue={r.pattern}
                            aria-label={`Rule ${i + 1} pattern`}
                            onBlur={(e) => {
                              const v = e.target.value.trim();
                              if (v && v !== r.pattern) commitRules(updateRule(rules, r.id, { pattern: v }));
                              else e.target.value = r.pattern;
                            }}
                          />
                        </div>
                      </td>
                      <td>
                        <select
                          className={styles.selectGhost}
                          value={r.category}
                          aria-label={`Rule ${i + 1} category`}
                          onChange={(e) => commitRules(updateRule(rules, r.id, { category: e.target.value }))}
                        >
                          {cats.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className={styles.num}>
                        {st.matches}
                        {st.fills > 0 && <span className={styles.fill}> · fills {st.fills}</span>}
                      </td>
                      <td className={styles.actions}>
                        <button type="button" className={styles.icon} disabled={i === 0}
                          onClick={() => commitRules(moveRule(rules, r.id, -1))} aria-label={`Move rule ${i + 1} up`}>↑</button>
                        <button type="button" className={styles.icon} disabled={i === rules.length - 1}
                          onClick={() => commitRules(moveRule(rules, r.id, 1))} aria-label={`Move rule ${i + 1} down`}>↓</button>
                        <button type="button" className={styles.danger}
                          onClick={() => commitRules(deleteRule(rules, r.id))} aria-label={`Delete rule ${i + 1}`}>Delete</button>
                      </td>
                    </tr>
                  );
                })}
                {ready && unusedTemplates.length > 0 && (
                  <>
                    <tr className={styles.groupRow}>
                      <td colSpan={6}>
                        {rules.length === 0 ? "Suggested rules to start with" : "More suggestions"}
                      </td>
                    </tr>
                    {unusedTemplates.map((t) => (
                      <tr key={`${t.pattern}-${t.category}-${t.matchField}`} className={styles.suggestRow}>
                        <td className={styles.num}>–</td>
                        <td><span className={styles.pill}>Suggested</span></td>
                        <td>
                          <span className={styles.word}>{FIELD_LABEL[t.matchField]} contains</span>{" "}
                          <code className={styles.code}>{t.pattern}</code>
                        </td>
                        <td>{nameOf(t.category)}</td>
                        <td className={styles.num}>
                          {txs.filter((x) => matchRule(x, [{ ...t, id: "_" }], cats)).length}
                        </td>
                        <td className={styles.actions}>
                          <button type="button" className={styles.btn} onClick={() => onAddTemplate(t)}>Add</button>
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
          </div>

          <div className={styles.tester}>
            <label className={styles.word} htmlFor="rule-test">Try a description</label>
            <input
              id="rule-test"
              className={styles.input}
              placeholder="Paste a line from a statement, e.g. NETFLIX.COM 866-579-7172"
              value={test}
              onChange={(e) => setTest(e.target.value)}
            />
            {testHit.map(([type, hit]) => (
              <span key={type} className={styles.hit}>
                {type === "income" ? "As income" : "As expense"}{" "}
                <strong className={hit ? undefined : styles.miss}>{hit ? nameOf(hit.category) : "No match"}</strong>
              </span>
            ))}
          </div>
        </section>
      </div>

      <aside className={s.side}>
        <section className={`${styles.card} ${s.grow}`} aria-label="Categories">
          <div className={styles.cardHead}>
            <h3>Categories</h3>
            <span className={styles.sub}>{cats.length} total. Click a name to rename it.</span>
          </div>
          <form className={styles.addBar} onSubmit={onAddCategory} aria-label="New category">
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
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
            <button type="submit" className={styles.btn} disabled={!newCat.trim()}>Add</button>
          </form>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th className={styles.num}>Rows</th>
                  <th className={styles.actions}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const list = cats.filter((c) => c.kind === g.kind);
                  if (!list.length) return null;
                  return [
                    <tr key={`g-${g.kind}`} className={styles.groupRow}>
                      <td colSpan={4}>{g.label} <span className={styles.count}>{list.length}</span></td>
                    </tr>,
                    ...list.map((c) => (
                      <tr key={c.id}>
                        <td>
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
                            <button type="button" className={styles.link} onClick={() => setEditing({ id: c.id, name: c.name })}>
                              {c.name}
                            </button>
                          )}
                        </td>
                        <td>
                          <select
                            className={styles.selectGhost}
                            value={c.kind}
                            aria-label={`Type for ${c.name}`}
                            onChange={(e) => commitCats(setCategoryKind(cats, c.id, e.target.value as Category["kind"]))}
                          >
                            {Object.entries(KIND_LABEL).map(([k, l]) => (
                              <option key={k} value={k}>{l}</option>
                            ))}
                          </select>
                        </td>
                        <td className={styles.num}>{usage.get(c.id) ?? 0}</td>
                        <td className={styles.actions}>
                          <button type="button" className={styles.danger} onClick={() => onDeleteCat(c)} aria-label={`Delete ${c.name}`} title="Delete category">
                            ✕
                          </button>
                        </td>
                      </tr>
                    )),
                  ];
                })}
              </tbody>
            </table>
          </div>
        </section>
      </aside>
    </div>
  );
}
