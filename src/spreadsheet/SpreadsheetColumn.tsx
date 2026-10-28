import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { amountCentsOf, centsToNumber, formatCents, parseToCents } from "../money";
import type { Category, TaxTreatment, Transaction, TransactionType } from "../types";
import { formatDate, formatMoney } from "./format";
import { isValidDate, parseAmount, totals } from "./engine";
import styles from "./SpreadsheetColumn.module.css";

export type SortKey = "date-desc" | "date-asc" | "amount-desc" | "amount-asc";
type Field = "date" | "description" | "category" | "amount";
const FIELDS: Field[] = ["date", "description", "category", "amount"];

type Props = {
  type: TransactionType;
  rows: Transaction[];
  sort: SortKey;
  categories: Category[];
  onAdd: () => void;
  onUpdate: (t: Transaction) => void;
  onDelete: (ids: string[]) => void;
  onMove: (ids: string[]) => void;
  focusEditId?: string | null;
  onFocusEditHandled?: () => void;
};

function sortRows(rows: Transaction[], sort: SortKey) {
  const r = [...rows];
  const [k, dir] = sort.split("-") as ["date" | "amount", "asc" | "desc"];
  r.sort((a, b) => (k === "date" ? a.date.localeCompare(b.date) : amountCentsOf(a) - amountCentsOf(b)) * (dir === "asc" ? 1 : -1));
  return r;
}

export function SpreadsheetColumn({ type, rows, sort, categories, onAdd, onUpdate, onDelete, onMove, focusEditId = null, onFocusEditHandled }: Props) {
  const isIncome = type === "income";
  const title = isIncome ? "Income" : "Expenditures";
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; field: Field } | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ left: 0, width: 0, client: 0 });
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setScroll({ left: el.scrollLeft, width: el.scrollWidth, client: el.clientWidth });
    const frame = requestAnimationFrame(update);
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [sorted.length]);
  const maxScroll = Math.max(0, scroll.width - scroll.client);
  const showHScroll = maxScroll > 1;
  const viewRatio = scroll.width > 0 ? scroll.client / scroll.width : 1;
  const thumbPct = Math.min(100, Math.max(12, viewRatio * 100));
  const thumbLeft = maxScroll > 0 ? (scroll.left / maxScroll) * (100 - thumbPct) : 0;
  const dragThumb = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startLeft = wrapRef.current?.scrollLeft ?? 0;
    const track = event.currentTarget.parentElement?.clientWidth ?? scroll.client;
    const travel = Math.max(1, track * (1 - thumbPct / 100));
    const move = (ev: PointerEvent) => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      wrap.scrollLeft = startLeft + ((ev.clientX - startX) / travel) * maxScroll;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const { income: incTotal, expenditure: expTotal } = totals(rows);
  const total = isIncome ? incTotal : expTotal;
  const sel = [...selected].filter((id) => rows.some((r) => r.id === id));
  const markSelected = (treatment: TaxTreatment) => {
    const stamp = new Date().toISOString();
    rows.filter((r) => sel.includes(r.id)).forEach((r) => onUpdate({ ...r, taxTreatment: treatment, updatedAt: stamp }));
  };

  const toggle = (id: string) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const begin = (row: Transaction, field: Field) => {
    setEditing({ id: row.id, field });
    const categoryLabel = field === "category" ? (categories.find((c) => c.id === row.category)?.name ?? row.category) : "";
    setDraft(field === "amount" ? formatCents(amountCentsOf(row), { symbol: false }) : field === "category" ? categoryLabel : String(row[field] ?? ""));
  };

  useEffect(() => {
    if (!focusEditId) return;
    const row = rows.find((r) => r.id === focusEditId);
    if (!row) return;
    setEditing({ id: row.id, field: "description" });
    setDraft(String(row.description ?? ""));
    onFocusEditHandled?.();
  }, [focusEditId, rows, onFocusEditHandled]);

  const validate = (field: Field, v: string): string | null => {
    if (field === "amount") return parseAmount(v) === null ? "Enter an amount like 1,234.50" : null;
    if (field === "date") return isValidDate(v.trim()) ? null : "Enter a valid date (YYYY-MM-DD)";
    return null;
  };

  const cancel = () => { setEditing(null); setError(null); };

  /** Returns false (and keeps the cell open) when the draft is invalid. */
  const commit = (): boolean => {
    if (!editing) return true;
    const err = validate(editing.field, draft);
    if (err) { setError(err); return false; }
    setError(null);
    const row = rows.find((r) => r.id === editing.id);
    if (row) {
      const next: Transaction = { ...row, updatedAt: new Date().toISOString() };
      if (editing.field === "amount") {
        const cents = parseToCents(draft);
        if (cents !== null) {
          next.amountCents = Math.abs(cents);
          next.amount = centsToNumber(next.amountCents);
        }
      } else if (editing.field === "date") {
        if (isValidDate(draft.trim())) next.date = draft.trim();
      } else if (editing.field === "category") {
        const raw = draft.trim();
        const match = categories.find((c) => c.id === raw || c.name.toLowerCase() === raw.toLowerCase());
        next.category = match ? match.id : raw;
      } else next[editing.field] = draft.trim();
      if (editing.field === "category" && draft.trim() && draft.trim() !== "Needs review") next.needsReview = false;
      if (JSON.stringify(next) !== JSON.stringify({ ...row, updatedAt: next.updatedAt })) onUpdate(next);
    }
    setEditing(null);
    return true;
  };

  const step = (row: Transaction, field: Field, dRow: number, dCol: number) => {
    if (!commit()) return;
    let ri = sorted.findIndex((r) => r.id === row.id) + dRow;
    let ci = FIELDS.indexOf(field) + dCol;
    if (ci >= FIELDS.length) { ci = 0; ri++; }
    if (ci < 0) { ci = FIELDS.length - 1; ri--; }
    const target = sorted[ri];
    if (target) requestAnimationFrame(() => begin(target, FIELDS[ci]));
  };

  const onKey = (e: KeyboardEvent, row: Transaction, field: Field) => {
    if (e.key === "Escape") { e.preventDefault(); cancel(); return; }
    if (e.key === "Tab") { e.preventDefault(); step(row, field, 0, e.shiftKey ? -1 : 1); }
    else if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); step(row, field, 1, 0); }
    else if (e.key === "ArrowUp") { e.preventDefault(); step(row, field, -1, 0); }
  };

  const renderCell = (row: Transaction, field: Field) => {
    const isEdit = editing?.id === row.id && editing.field === field;
    const cls = field === "amount" ? styles.amount : field === "description" ? styles.desc : undefined;
    if (isEdit) {
      return (
        <td className={`${cls ?? ""} ${styles.editing} ${error ? styles.invalidCell : ""}`}>
          <input autoFocus className={styles.cellInput} value={draft}
            aria-label={`${field} for ${row.description || "row"}`}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={error ? `err-${type}` : undefined}
            type={field === "date" ? "date" : "text"}
            list={field === "category" ? `cats-${type}` : undefined}
            inputMode={field === "amount" ? "decimal" : undefined}
            onChange={(e) => { setDraft(e.target.value); if (error) setError(validate(field, e.target.value)); }}
            onBlur={() => { if (!commit()) cancel(); }} onKeyDown={(e) => onKey(e, row, field)} />
        </td>
      );
    }
    let content: ReactNode = row[field];
    if (field === "date") content = formatDate(row.date);
    if (field === "amount") content = formatCents(amountCentsOf(row), { symbol: false });
    if (field === "category") {
      const label = categories.find((c) => c.id === row.category)?.name ?? row.category;
      content = row.needsReview && (!row.category || row.category === "Needs review")
        ? <span className={styles.reviewPill}>Needs review</span>
        : <span className={styles.cat}>{label || "—"}{row.taxTreatment === "business" ? " · Biz" : row.taxTreatment === "personal" ? " · Personal" : ""}</span>;
    }
    if (field === "description")
      content = (<>
        <span className={styles.descText}>{row.description || <span className={styles.placeholder}>Description</span>}</span>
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
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" className={styles.hBtn} onClick={() => markSelected("business")}>Business</button>
            <button type="button" className={styles.hBtn} onClick={() => markSelected("personal")}>Personal</button>
            <button type="button" className={styles.hBtn} onClick={() => { onMove(sel); setSelected(new Set()); }}>
              Move to {isIncome ? "Expenditures" : "Income"}
            </button>
            <button type="button" className={`${styles.hBtn} ${styles.danger}`} onClick={() => { onDelete(sel); setSelected(new Set()); }}>Delete</button>
          </>) : (
            <button type="button" className={styles.hBtn} onClick={onAdd}>+ Add row</button>
          )}
        </div>
      </header>

      <datalist id={`cats-${type}`}>{categories.map((c) => <option key={c.id} value={c.name} />)}</datalist>

      <div ref={wrapRef} className={styles.tableWrap} id={`ledger-scroll-${type}`}>
        <table className={styles.table}>
          <colgroup>
            <col className={styles.colCheck} />
            <col className={styles.colDate} />
            <col className={styles.colDesc} />
            <col className={styles.colCat} />
            <col className={styles.colAmt} />
          </colgroup>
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
              <tr><td colSpan={5} className={styles.empty}>
                {rows.length === 0 ? (
                  <div className={styles.emptyFilter}>
                    <p className={styles.emptyFilterHead}>No {isIncome ? "income" : "expenditures"} yet</p>
                    <p className={styles.emptyFilterText}>
                      {isIncome ? "Deposits, refunds and transfers in" : "Purchases, bills and transfers out"} appear here after you import a statement or add a row.
                      Click a cell or press Enter to edit; Tab moves across, Esc cancels.
                    </p>
                    <div className={styles.emptyFilterActions}>
                      <button type="button" className={styles.emptyPrimary} onClick={onAdd}>Add {isIncome ? "income" : "expense"} row</button>
                    </div>
                  </div>
                ) : "No rows match the current filter."}
              </td></tr>
            ) : sorted.map((row) => (
              <tr key={row.id} className={`${row.needsReview ? styles.review : ""} ${selected.has(row.id) ? styles.selected : ""}`}>
                <td><input type="checkbox" checked={selected.has(row.id)} onChange={() => toggle(row.id)} aria-label={`Select ${row.description}`} /></td>
                {FIELDS.map((f) => <Fragment key={f}>{renderCell(row, f)}</Fragment>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showHScroll ? (
        <div
          className={styles.hScroll}
          role="scrollbar"
          aria-orientation="horizontal"
          aria-controls={`ledger-scroll-${type}`}
          aria-valuemin={0}
          aria-valuemax={Math.round(maxScroll)}
          aria-valuenow={Math.round(scroll.left)}
          aria-label={`Scroll ${title} sideways`}
          onPointerDown={(event) => {
            if (event.target !== event.currentTarget || !wrapRef.current) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = (event.clientX - rect.left) / rect.width;
            wrapRef.current.scrollLeft = ratio * maxScroll;
          }}
        >
          <div className={styles.hThumb} style={{ width: `${thumbPct}%`, left: `${thumbLeft}%` }} onPointerDown={dragThumb} />
        </div>
      ) : null}

      {error && <div id={`err-${type}`} role="alert" className={styles.errorBar}>{error} — press Esc to cancel.</div>}

      <footer className={styles.footer}>
        <span className={styles.footerLabel}>{title} total</span>
        <span className={`${styles.footerTotal} ${isIncome ? styles.inc : styles.exp}`}>{formatMoney(total)}</span>
      </footer>
    </section>
  );
}
