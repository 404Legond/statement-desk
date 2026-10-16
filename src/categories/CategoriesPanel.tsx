import { useCallback, useEffect, useMemo, useState } from "react";
import { listTransactions } from "../storage/db";
import type { CategorizationRule, Category, Transaction } from "../types";
import {
  addCategory, addRule, applyRules, deleteCategory, deleteRule, matchRule, moveRule,
  renameCategory, setCategoryKind, updateRule,
} from "./rules";
import { loadCategories, loadRules, saveCategories, saveRules, saveTransactions } from "./store";
import styles from "./CategoriesPanel.module.css";

const KIND_LABEL: Record<Category["kind"], string> = { income: "Income", expenditure: "Expense", either: "Either" };

type Props = { onSaved?: (iso: string) => void };

export function CategoriesPanel({ onSaved }: Props) {
  const [cats, setCats] = useState<Category[]>([]);
  const [rules, setRules] = useState<CategorizationRule[]>([]);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [newCat, setNewCat] = useState("");
  const [newKind, setNewKind] = useState<Category["kind"]>("expenditure");
  const [newMatch, setNewMatch] = useState("");
  const [newRuleCat, setNewRuleCat] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [test, setTest] = useState("");

  useEffect(() => {
    (async () => {
      const [c, r, t] = await Promise.all([loadCategories(), loadRules(), listTransactions()]);
      setCats(c); setRules(r); setTxs(t);
      setNewRuleCat(c.find((x) => x.kind !== "income")?.id ?? c[0]?.id ?? "");
    })();
  }, []);

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of txs) m.set(t.category, (m.get(t.category) ?? 0) + 1);
    return m;
  }, [txs]);
  const uncategorized = usage.get("") ?? 0;
  const name = (id: string) => cats.find((c) => c.id === id)?.name ?? "(deleted)";

  const run = useCallback(async (fn: () => Promise<string | void>) => {
    setError(null);
    try {
      const iso = await fn();
      if (iso) onSaved?.(iso);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [onSaved]);

  const commitCats = (next: Category[]) => run(async () => { setCats(next); return saveCategories(next); });
  const commitRules = (next: CategorizationRule[]) => run(async () => { setRules(next); return saveRules(next); });

  const onAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const next = addCategory(cats, newCat, newKind);
      setCats(next); setNewCat("");
      return saveCategories(next);
    });
  };

  const onRename = (id: string, value: string) =>
    run(async () => {
      setEditing(null);
      if (value.trim() === name(id)) return;
      const next = renameCategory(cats, id, value);
      setCats(next);
      return saveCategories(next);
    });

  const onDelete = (c: Category) => {
    const n = usage.get(c.id) ?? 0;
    const rn = rules.filter((r) => r.categoryId === c.id).length;
    if (!window.confirm(`Delete "${c.name}"? ${n} row(s) become uncategorized and Needs review; ${rn} rule(s) are removed.`)) return;
    run(async () => {
      const r = deleteCategory(cats, rules, txs, c.id);
      setCats(r.categories); setRules(r.rules);
      setTxs(txs.map((t) => r.changed.find((x) => x.id === t.id) ?? t));
      await saveTransactions(r.changed);
      await saveRules(r.rules);
      return saveCategories(r.categories);
    });
  };

  const onAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const next = addRule(rules, cats, newMatch, newRuleCat);
      setRules(next); setNewMatch("");
      return saveRules(next);
    });
  };

  const onApply = () =>
    run(async () => {
      const changed = applyRules(txs, rules, cats);
      setTxs(txs.map((t) => changed.find((x) => x.id === t.id) ?? t));
      await saveTransactions(changed);
      setStatus(`Categorized ${changed.length} of ${uncategorized} uncategorized row(s). Rows with a category were left alone.`);
    });

  const testHit = test.trim()
    ? (["expenditure", "income"] as const).map((type) => [type, matchRule({ description: test, type }, rules, cats)] as const)
    : [];

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.lede}>
          Rules suggest a category when a description contains the text. They never overwrite a category you set.
        </p>
        <button className={styles.primary} onClick={onApply} disabled={!uncategorized || !rules.length}>
          Apply rules to {uncategorized} uncategorized
        </button>
      </header>
      {error && <div role="alert" className={styles.error}>{error}</div>}
      {status && <div role="status" className={styles.status}>{status}</div>}

      <div className={styles.grid}>
        <section className={styles.card} aria-label="Categories">
          <div className={styles.cardHead}><span>Categories</span><span className={styles.count}>{cats.length}</span></div>
          <div className={styles.scroll}>
          <table className={styles.table}>
            <thead><tr><th>Name</th><th>Type</th><th className={styles.num}>Rows</th><th className={styles.num}>Rules</th><th /></tr></thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.id}>
                  <td>
                    {editing?.id === c.id ? (
                      <input autoFocus className={styles.cellInput} value={editing.name} aria-label={`Rename ${c.name}`}
                        onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                        onBlur={() => onRename(c.id, editing.name)}
                        onKeyDown={(e) => { if (e.key === "Enter") onRename(c.id, editing.name); if (e.key === "Escape") setEditing(null); }} />
                    ) : (
                      <button className={styles.link} onClick={() => setEditing({ id: c.id, name: c.name })} title="Rename">{c.name}</button>
                    )}
                  </td>
                  <td>
                    <select className={styles.select} value={c.kind} aria-label={`Type for ${c.name}`}
                      onChange={(e) => commitCats(setCategoryKind(cats, c.id, e.target.value as Category["kind"]))}>
                      {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </td>
                  <td className={styles.num}>{usage.get(c.id) ?? 0}</td>
                  <td className={styles.num}>{rules.filter((r) => r.categoryId === c.id).length}</td>
                  <td className={styles.actions}><button className={styles.danger} onClick={() => onDelete(c)} aria-label={`Delete ${c.name}`}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <form className={styles.addRow} onSubmit={onAddCategory}>
            <input className={styles.input} placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} aria-label="New category name" />
            <select className={styles.select} value={newKind} onChange={(e) => setNewKind(e.target.value as Category["kind"])} aria-label="New category type">
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <button className={styles.btn} disabled={!newCat.trim()}>Add category</button>
          </form>
        </section>

        <section className={styles.card} aria-label="Rules">
          <div className={styles.cardHead}><span>Rules <em>first match wins</em></span><span className={styles.count}>{rules.length}</span></div>
          <div className={styles.scroll}>
          <table className={styles.table}>
            <thead><tr><th className={styles.num}>#</th><th>Description contains</th><th>Category</th><th /></tr></thead>
            <tbody>
              {rules.length === 0 && <tr><td colSpan={4} className={styles.muted}>No rules yet. Example: contains “NETFLIX” → Subscriptions.</td></tr>}
              {rules.map((r, i) => (
                <tr key={r.id}>
                  <td className={styles.num}>{i + 1}</td>
                  <td>
                    <input className={styles.cellInput} defaultValue={r.match} aria-label={`Rule ${i + 1} text`}
                      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== r.match) commitRules(updateRule(rules, r.id, { match: v })); else e.target.value = r.match; }} />
                  </td>
                  <td>
                    <select className={styles.select} value={r.categoryId} aria-label={`Rule ${i + 1} category`}
                      onChange={(e) => commitRules(updateRule(rules, r.id, { categoryId: e.target.value }))}>
                      {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </td>
                  <td className={styles.actions}>
                    <button className={styles.icon} disabled={i === 0} onClick={() => commitRules(moveRule(rules, r.id, -1))} aria-label={`Move rule ${i + 1} up`}>↑</button>
                    <button className={styles.icon} disabled={i === rules.length - 1} onClick={() => commitRules(moveRule(rules, r.id, 1))} aria-label={`Move rule ${i + 1} down`}>↓</button>
                    <button className={styles.danger} onClick={() => commitRules(deleteRule(rules, r.id))} aria-label={`Delete rule ${i + 1}`}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <form className={styles.addRow} onSubmit={onAddRule}>
            <input className={styles.input} placeholder='Text, e.g. "NETFLIX"' value={newMatch} onChange={(e) => setNewMatch(e.target.value)} aria-label="Rule text" />
            <select className={styles.select} value={newRuleCat} onChange={(e) => setNewRuleCat(e.target.value)} aria-label="Rule category">
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className={styles.btn} disabled={!newMatch.trim() || !newRuleCat}>Add rule</button>
          </form>
          <div className={styles.tester}>
            <input className={styles.input} placeholder="Test a description" value={test} onChange={(e) => setTest(e.target.value)} aria-label="Test a description" />
            {testHit.map(([type, hit]) => (
              <span key={type} className={styles.muted}>{type === "income" ? "As income" : "As expense"}: <strong>{hit ? name(hit.categoryId) : "no match"}</strong></span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
