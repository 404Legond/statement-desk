import { Fragment, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Transaction, TransactionType } from "../types";
import { formatAmount, formatDate, formatMoney } from "./format";
import styles from "./SpreadsheetColumn.module.css";

export type SortKey = "date-desc" | "date-asc" | "amount-desc" | "amount-asc";
type Field = "date" | "description" | "category" | "amount";
const FIELDS: Field[] = ["date", "description", "category", "amount"];

type Props = {
  type: TransactionType;
  rows: Transaction[];
  sort: SortKey;
  categories: string[];
  onAdd: () => void;
  onUpdate: (t: Transaction) => void;
  onDelete: (ids: string[]) => void;
  onMove: (ids: string[]) => void;
  onImport?: () => void;
  /** True when workspace filters hide some ledger rows. */
  filtered?: boolean;
};

function sortRows(rows: Transaction[], sort: SortKey) {
  const r = [...rows];
  const [k, dir] = sort.split("-") as ["date" | "amount", "asc" | "desc"];
  r.sort((a, b) => (k === "date" ? a.date.localeCompare(b.date) : a.amount - b.amount) * (dir === "asc" ? 1 : -1));
  return r;
}

export function SpreadsheetColumn({ type, rows, sort, categories, onAdd, onUpdate, onDelete, onMove, onImport, filtered }: Props) {
  const isIncome = type === "income";
  const title = isIncome ? "Income" : "Expenditures";
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; field: Field } | null>(null);
  const [draft, setDraft] = useState("");
  const total = rows.reduce((s, t) => s + t.amount, 0);
  const sel = [...selected].filter((id) => rows.some((r) => r.id === id));

  const toggle = (id: string) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const begin = (row: Transaction, field: Field) => {
    setEditing({ id: row.id, field });
    setDraft(field === "amount" ? row.amount.toFixed(2) : String(row[field] ?? ""));
  };

  const commit = () => {
    if (!editing) return;
    const row = rows.find((r) => r.id === editing.id);
    if (row) {
      const next: Transaction = { ...row, updatedAt: new Date().toISOString() };
      if (editing.field === "amount") {
        const v = Math.abs(parseFloat(draft.replace(/[$,]/g, "")));
        if (!Number.isNaN(v)) next.amount = v;
      } else next[editing.field] = draft.trim();
      if (editing.field === "category" && draft.trim() && draft.trim() !== "Needs review") next.needsReview = false;
      if (JSON.stringify(next) !== JSON.stringify({ ...row, updatedAt: next.updatedAt })) onUpdate(next);
    }
    setEditing(null);
  };

  const step = (row: Transaction, field: Field, dRow: number, dCol: number) => {
    commit();
    let ri = sorted.findIndex((r) => r.id === row.id) + dRow;
    let ci = FIELDS.indexOf(field) + dCol;
    if (ci >= FIELDS.length) { ci = 0; ri++; }
    if (ci < 0) { ci = FIELDS.length - 1; ri--; }
    const target = sorted[ri];
    if (target) requestAnimationFrame(() => begin(target, FIELDS[ci]));
  };

  const onKey = (e: KeyboardEvent, row: Transaction, field: Field) => {
    if (e.key === "Escape") { setEditing(null); return; }
    if (e.key === "Tab") { e.preventDefault(); step(row, field, 0, e.shiftKey ? -1 : 1); }
    else if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); step(row, field, 1, 0); }
    else if (e.key === "ArrowUp") { e.preventDefault(); step(row, field, -1, 0); }
  };

  const renderCell = (row: Transaction, field: Field) => {
    const isEdit = editing?.id === row.id && editing.field === field;
    const cls = field === "amount" ? styles.amount : field === "description" ? styles.desc : undefined;
    if (isEdit) {
      return (
        <td className={`${cls ?? ""} ${styles.editing}`}>
          <input autoFocus className={styles.cellInput} value={draft}
            type={field === "date" ? "date" : "text"}
            list={field === "category" ? `cats-${type}` : undefined}
            inputMode={field === "amount" ? "decimal" : undefined}
            onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => onKey(e, row, field)} />
        </td>
      );
    }
    let content: ReactNode = row[field];
    if (field === "date") content = formatDate(row.date);
    if (field === "amount") content = formatAmount(row.amount);
    if (field === "category")
      content = row.needsReview && (!row.category || row.category === "Needs review")
        ? <span className={styles.reviewPill}>Needs review</span>
        : <span className={styles.cat}>{row.category || "—"}</span>;
    if (field === "description")
      content = (<>
        <span className={styles.descText}>{row.description}</span>
        {row.account && <span className={styles.acct}>{row.account}</span>}
      </>);
    return (
      <td className={cls} tabIndex={0} onClick={() => begin(row, field)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); begin(row, field); } }}>
        {content}
      </td>
    );
  };

  return (
    <section className={styles.column} aria-label={title} data-column={type}>
      <header className={styles.header}>
        <span className={`${styles.swatch} ${isIncome ? styles.swatchIncome : styles.swatchExpense}`} aria-hidden />
        <h2 className={styles.title}>{title}</h2>
        <span className={styles.count}>{rows.length} rows</span>
        <div className={styles.headerActions}>
          {sel.length > 0 ? (<>
            <span className={styles.selCount}>{sel.length} selected</span>
            <select className={styles.bulk} value="" aria-label="Set category for selected"
              onChange={(e) => { const c = e.target.value; if (!c) return;
                rows.filter((r) => sel.includes(r.id)).forEach((r) => onUpdate({ ...r, category: c, needsReview: false, updatedAt: new Date().toISOString() })); }}>
              <option value="">Set category…</option>
              {categories.filter((c) => c !== "Needs review").map((c) => <option key={c}>{c}</option>)}
            </select>
            <button type="button" className={styles.hBtn} onClick={() => { onMove(sel); setSelected(new Set()); }}>
              Move to {isIncome ? "Expenditures" : "Income"}
            </button>
            <button type="button" className={`${styles.hBtn} ${styles.danger}`} onClick={() => { onDelete(sel); setSelected(new Set()); }}>Delete</button>
          </>) : (
            <button type="button" className={styles.hBtn} onClick={onAdd}>+ Add row</button>
          )}
        </div>
      </header>

      <datalist id={`cats-${type}`}>{categories.map((c) => <option key={c} value={c} />)}</datalist>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <colgroup><col style={{ width: 30 }} /><col style={{ width: 74 }} /><col /><col style={{ width: 128 }} /><col style={{ width: 96 }} /></colgroup>
          <thead>
            <tr>
              <th><input type="checkbox" aria-label={`Select all ${title}`}
                checked={sorted.length > 0 && sel.length === sorted.length}
                onChange={(e) => setSelected(new Set(e.target.checked ? sorted.map((r) => r.id) : []))} /></th>
              <th>Date</th><th>Description</th><th>Category</th><th className={styles.amount}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={5} className={styles.empty}>
                  <div className={styles.emptyFilter}>
                    <p className={styles.emptyFilterHead}>{filtered ? "No matching rows" : "No rows in this column"}</p>
                    <p className={styles.emptyFilterText}>
                      {filtered
                        ? "Try clearing filters, or import another statement."
                        : "Import a statement or add a row to fill this register."}
                    </p>
                    <div className={styles.emptyFilterActions}>
                      {onImport && (
                        <button type="button" className={styles.emptyPrimary} onClick={onImport}>
                          Import statement
                        </button>
                      )}
                      <button type="button" className={styles.emptyGhost} onClick={onAdd}>
                        + Add row
                      </button>
                    </div>
                  </div>
                </td>
              </tr>
            ) : sorted.map((row) => (
              <tr key={row.id} className={`${row.needsReview ? styles.review : ""} ${selected.has(row.id) ? styles.selected : ""}`}>
                <td><input type="checkbox" checked={selected.has(row.id)} onChange={() => toggle(row.id)} aria-label={`Select ${row.description}`} /></td>
                {FIELDS.map((f) => <Fragment key={f}>{renderCell(row, f)}</Fragment>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <footer className={styles.footer}>
        <span className={styles.footerLabel}>{title} total</span>
        <span className={`${styles.footerTotal} ${isIncome ? styles.inc : styles.exp}`}>{formatMoney(total)}</span>
      </footer>
    </section>
  );
}
