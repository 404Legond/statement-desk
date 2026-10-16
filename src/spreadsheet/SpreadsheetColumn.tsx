import { useEffect, useRef, useState } from "react";
import type { Transaction, TransactionType } from "../types";
import type { EditableField } from "./engine";
import styles from "./SpreadsheetColumn.module.css";

const FIELDS: EditableField[] = ["date", "description", "category", "amount"];
const LABELS: Record<string, string> = { date: "Date", description: "Description", category: "Category", amount: "Amount" };

type Props = {
  type: TransactionType;
  rows: Transaction[];
  total: number;
  selected: Set<string>;
  onToggleSelect: (id: string, on: boolean) => void;
  onEdit: (id: string, field: EditableField, raw: string) => void;
  onAddRow: (afterId?: string) => void;
  onDelete: (id: string) => void;
  onMoveColumn: (id: string) => void;
  onReorder: (id: string, dir: -1 | 1) => void;
};

function formatMoney(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", minimumFractionDigits: 2 });
}

type Pos = { r: number; c: number };

export function SpreadsheetColumn(p: Props) {
  const { type, rows, total } = p;
  const isIncome = type === "income";
  const title = isIncome ? "Income" : "Expenditures";
  const [active, setActive] = useState<Pos | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // draft text while editing
  const tableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    if (!active || editing !== null) return;
    const el = tableRef.current?.querySelector<HTMLElement>(`[data-cell="${active.r}-${active.c}"]`);
    el?.focus();
  }, [active, editing]);

  const clamp = (r: number, c: number): Pos => ({
    r: Math.max(0, Math.min(rows.length - 1, r)),
    c: Math.max(0, Math.min(FIELDS.length - 1, c)),
  });

  const commit = () => {
    if (active && editing !== null) {
      const row = rows[active.r];
      if (row) p.onEdit(row.id, FIELDS[active.c], editing);
    }
    setEditing(null);
  };

  const next = (pos: Pos, back: boolean): Pos => {
    let { r, c } = pos;
    c += back ? -1 : 1;
    if (c >= FIELDS.length) { c = 0; r += 1; }
    if (c < 0) { c = FIELDS.length - 1; r -= 1; }
    return clamp(r, c);
  };

  const onCellKey = (e: React.KeyboardEvent, pos: Pos) => {
    const row = rows[pos.r];
    if (editing !== null) {
      if (e.key === "Enter") { e.preventDefault(); commit(); setActive(clamp(pos.r + 1, pos.c)); }
      else if (e.key === "Tab") { e.preventDefault(); commit(); setActive(next(pos, e.shiftKey)); }
      else if (e.key === "Escape") { e.preventDefault(); setEditing(null); }
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault(); p.onReorder(row.id, e.key === "ArrowUp" ? -1 : 1);
      setActive(clamp(pos.r + (e.key === "ArrowUp" ? -1 : 1), pos.c));
    } else if (moves[e.key]) {
      e.preventDefault(); setActive(clamp(pos.r + moves[e.key][0], pos.c + moves[e.key][1]));
    } else if (e.key === "Tab") {
      e.preventDefault(); setActive(next(pos, e.shiftKey));
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault(); setEditing(String(row[FIELDS[pos.c]] ?? ""));
    } else if ((e.key === "Delete" || e.key === "Backspace") && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); p.onDelete(row.id); setActive(clamp(pos.r, pos.c));
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); setEditing(e.key); // type-to-replace
    }
  };

  return (
    <section className={styles.column} aria-label={title} data-column={type}>
      <header className={`${styles.header} ${isIncome ? styles.headerIncome : styles.headerExpense}`}>
        <h2 className={`${styles.title} ${isIncome ? styles.titleIncome : styles.titleExpense}`}>{title}</h2>
        <span className={styles.count}>{rows.length} {rows.length === 1 ? "row" : "rows"}</span>
      </header>
      <div className={styles.tableWrap}>
        <table className={styles.table} ref={tableRef} role="grid" aria-label={`${title} ledger`}>
          <thead>
            <tr>
              <th scope="col" aria-label="Select" />
              {FIELDS.map((f) => (
                <th key={f} scope="col" className={f === "amount" ? styles.amount : undefined}>{LABELS[f]}</th>
              ))}
              <th scope="col" aria-label="Row actions" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={6} className={styles.empty}>No transactions yet. Import a statement or add a row.</td></tr>
            ) : (
              rows.map((row, r) => (
                <tr key={row.id} data-needs-review={row.needsReview || undefined} aria-selected={p.selected.has(row.id)}>
                  <td>
                    <input type="checkbox" aria-label={`Select ${row.description || "row"}`}
                      checked={p.selected.has(row.id)} onChange={(e) => p.onToggleSelect(row.id, e.target.checked)} />
                  </td>
                  {FIELDS.map((f, c) => {
                    const isActive = active?.r === r && active?.c === c;
                    const shown = f === "amount" ? formatMoney(row.amount) : String(row[f] ?? "");
                    return (
                      <td key={f} data-cell={`${r}-${c}`} tabIndex={isActive || (!active && r === 0 && c === 0) ? 0 : -1}
                        role="gridcell" className={f === "amount" ? styles.amount : undefined}
                        aria-label={`${LABELS[f]}: ${shown}`}
                        onClick={() => setActive({ r, c })}
                        onDoubleClick={() => { setActive({ r, c }); setEditing(String(row[f] ?? "")); }}
                        onKeyDown={(e) => onCellKey(e, { r, c })}>
                        {isActive && editing !== null ? (
                          <input autoFocus value={editing} aria-label={`Edit ${LABELS[f]}`}
                            type={f === "date" ? "text" : "text"} inputMode={f === "amount" ? "decimal" : undefined}
                            onChange={(e) => setEditing(e.target.value)} onBlur={commit} />
                        ) : (
                          <>{shown}{f === "description" && row.needsReview && <span className={styles.flag}> Needs review</span>}</>
                        )}
                      </td>
                    );
                  })}
                  <td>
                    <button type="button" title={`Move to ${isIncome ? "Expenditures" : "Income"}`} onClick={() => p.onMoveColumn(row.id)}>⇄</button>
                    <button type="button" title="Insert row below" onClick={() => p.onAddRow(row.id)}>+</button>
                    <button type="button" title="Delete row" onClick={() => p.onDelete(row.id)}>×</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className={styles.footer}>
        <button type="button" className={styles.addRow} onClick={() => p.onAddRow()}>+ Add row</button>
        <div>
          <span className={styles.footerLabel}>Total · </span>
          <span className={styles.footerTotal}>{formatMoney(total)}</span>
        </div>
      </div>
    </section>
  );
}
