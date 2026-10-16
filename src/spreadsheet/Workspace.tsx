import { useMemo, useState } from "react";
import type { Transaction, TransactionType } from "../types";
import * as E from "./engine";
import { SpreadsheetColumn } from "./SpreadsheetColumn";
import styles from "./Workspace.module.css";

type Props = {
  transactions: Transaction[];
  /** Called with the full next list after every edit; the caller persists it (autosave). */
  onChange: (next: Transaction[]) => void;
};

function formatMoney(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", minimumFractionDigits: 2 });
}

export function Workspace({ transactions, onChange }: Props) {
  const [filter, setFilter] = useState<E.Filter>({});
  const [sortKey, setSortKey] = useState<E.SortKey>("manual");
  const [sortDir, setSortDir] = useState<E.SortDir>("asc");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkCategory, setBulkCategory] = useState("");

  const income = useMemo(() => E.view(transactions, "income", filter, sortKey, sortDir), [transactions, filter, sortKey, sortDir]);
  const expenditures = useMemo(() => E.view(transactions, "expenditure", filter, sortKey, sortDir), [transactions, filter, sortKey, sortDir]);
  const t = useMemo(() => E.totals(transactions), [transactions]);
  const shown = useMemo(() => E.totals([...income, ...expenditures]), [income, expenditures]);
  const filtered = income.length + expenditures.length !== transactions.length;

  const apply = (next: Transaction[]) => { if (next !== transactions) onChange(next); };
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const ids = [...selected].filter((id) => transactions.some((x) => x.id === id));

  const colProps = (type: TransactionType) => ({
    selected,
    onToggleSelect: toggle,
    onEdit: (id: string, f: E.EditableField, raw: string) => apply(E.updateCell(transactions, id, f, raw)),
    onAddRow: (after?: string) => apply(E.addRow(transactions, E.createRow(type), after)),
    onDelete: (id: string) => apply(E.deleteRows(transactions, [id])),
    onMoveColumn: (id: string) => apply(E.setType(transactions, [id], type === "income" ? "expenditure" : "income")),
    onReorder: (id: string, dir: -1 | 1) => { if (sortKey === "manual") apply(E.moveRow(transactions, id, dir)); },
  });

  return (
    <div className={styles.workspace}>
      <div className={styles.toolbar} role="toolbar" aria-label="Ledger tools">
        <input type="search" placeholder="Search description, category, account" aria-label="Search"
          value={filter.search ?? ""} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
        <input type="date" aria-label="From date" value={filter.dateFrom ?? ""} onChange={(e) => setFilter({ ...filter, dateFrom: e.target.value || undefined })} />
        <input type="date" aria-label="To date" value={filter.dateTo ?? ""} onChange={(e) => setFilter({ ...filter, dateTo: e.target.value || undefined })} />
        <label><input type="checkbox" checked={filter.needsReview === true}
          onChange={(e) => setFilter({ ...filter, needsReview: e.target.checked ? true : undefined })} /> Needs review</label>
        <select aria-label="Sort by" value={sortKey} onChange={(e) => setSortKey(e.target.value as E.SortKey)}>
          <option value="manual">Manual order</option><option value="date">Date</option>
          <option value="amount">Amount</option><option value="description">Description</option>
        </select>
        <button type="button" onClick={() => setSortDir(sortDir === "asc" ? "desc" : "asc")} aria-label="Toggle sort direction">
          {sortDir === "asc" ? "↑" : "↓"}
        </button>
        {ids.length > 0 && (
          <span className={styles.bulk} aria-label="Bulk actions">
            {ids.length} selected
            <input placeholder="Category" aria-label="Bulk category" value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)} />
            <button type="button" disabled={!bulkCategory} onClick={() => apply(E.bulkUpdate(transactions, ids, { category: bulkCategory }))}>Set category</button>
            <button type="button" onClick={() => apply(E.setType(transactions, ids, "income"))}>To income</button>
            <button type="button" onClick={() => apply(E.setType(transactions, ids, "expenditure"))}>To expenditures</button>
            <button type="button" onClick={() => apply(E.bulkUpdate(transactions, ids, { needsReview: false }))}>Mark reviewed</button>
            <button type="button" onClick={() => { apply(E.deleteRows(transactions, ids)); setSelected(new Set()); }}>Delete</button>
            <button type="button" onClick={() => setSelected(new Set())}>Clear</button>
          </span>
        )}
      </div>
      <div className={styles.grid}>
        <SpreadsheetColumn type="income" rows={income} total={shown.income} {...colProps("income")} />
        <SpreadsheetColumn type="expenditure" rows={expenditures} total={shown.expenditure} {...colProps("expenditure")} />
      </div>
      <footer className={styles.summary} aria-live="polite">
        <div className={styles.summaryItem}><span className={styles.summaryLabel}>Total income</span><span className={styles.summaryValue}>{formatMoney(t.income)}</span></div>
        <div className={styles.summaryItem}><span className={styles.summaryLabel}>Total expenditures</span><span className={styles.summaryValue}>{formatMoney(t.expenditure)}</span></div>
        <div className={styles.summaryItem}><span className={styles.summaryLabel}>Net cash flow</span>
          <span className={`${styles.summaryValue} ${t.net >= 0 ? styles.netPositive : styles.netNegative}`}>{formatMoney(t.net)}</span></div>
        {filtered && <div className={styles.summaryItem}><span className={styles.summaryLabel}>Filtered net</span><span className={styles.summaryValue}>{formatMoney(shown.net)}</span></div>}
      </footer>
    </div>
  );
}
