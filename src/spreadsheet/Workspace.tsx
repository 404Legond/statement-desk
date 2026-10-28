import { useEffect, useMemo, useState } from "react";
import type { Category, Transaction, TransactionType } from "../types";
import { amountCentsOf, formatCents } from "../money";
import { SpreadsheetColumn, type SortKey } from "./SpreadsheetColumn";
import { totals } from "./engine";
import styles from "./Workspace.module.css";

type Props = {
  transactions: Transaction[];
  onAdd: (type: TransactionType) => void;
  onUpdate: (t: Transaction) => void;
  onDelete: (ids: string[]) => void;
  onMove: (ids: string[]) => void;
  onImport?: () => void;
  categories?: Category[];
  /** Optional query from the shell search bar. */
  globalQuery?: string;
  /** After manual Add, focus the new row's description cell. */
  focusEditId?: string | null;
  onFocusEditHandled?: () => void;
};

export function Workspace({ transactions, onAdd, onUpdate, onDelete, onMove, onImport, categories = [], globalQuery = "", focusEditId = null, onFocusEditHandled }: Props) {
  const [query, setQuery] = useState(globalQuery);
  const [category, setCategory] = useState("");
  const [account, setAccount] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("date-desc");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [year, setYear] = useState("");

  useEffect(() => {
    setQuery(globalQuery);
  }, [globalQuery]);

  const accounts = useMemo(
    () => [...new Set(transactions.map((t) => t.account).filter(Boolean))] as string[],
    [transactions],
  );
  const years = useMemo(() => {
    const set = new Set<number>();
    for (const t of transactions) {
      const y = Number(t.date.slice(0, 4));
      if (y >= 1900 && y <= 2200) set.add(y);
    }
    return [...set].sort((a, b) => b - a);
  }, [transactions]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
    return transactions.filter((t) => {
      const label = nameOf(t.category);
      const plain = formatCents(amountCentsOf(t), { symbol: false, grouping: false });
      const grouped = formatCents(amountCentsOf(t), { symbol: false, grouping: true });
      const qFlat = q.replace(/[$,]/g, "");
      const hit = !q || [t.description, t.merchant ?? "", t.category, label, t.account ?? "", plain, grouped].some((v) => v.toLowerCase().includes(q))
        || plain.replace(/[$,]/g, "").includes(qFlat);
      return hit
        && (!category || t.category === category || t.category.toLowerCase() === nameOf(category).toLowerCase() || nameOf(t.category).toLowerCase() === nameOf(category).toLowerCase())
        && (!account || t.account === account)
        && (!reviewOnly || t.needsReview)
        && (!dateFrom || t.date >= dateFrom)
        && (!dateTo || t.date <= dateTo);
    });
  }, [transactions, query, category, account, reviewOnly, dateFrom, dateTo, categories]);

  const income = visible.filter((t) => t.type === "income");
  const spend = visible.filter((t) => t.type === "expenditure");
  const filtered = visible.length !== transactions.length;
  const shown = filtered ? visible : transactions;
  const shownTotals = totals(shown);
  const reviewCount = transactions.filter((t) => t.needsReview).length;

  return (
    <div className={styles.workspace}>
      {transactions.length === 0 ? (
        <div className={styles.grid}>
          {(["income", "expenditure"] as const).map((type) => (
            <section key={type} className={styles.emptyPanel} aria-label={type === "income" ? "Income" : "Expenditures"}>
              <h2 className={styles.emptyTitle}>{type === "income" ? "Income" : "Expenditures"}</h2>
              <div className={styles.emptyBody}>
                <div className={styles.emptyMark} aria-hidden>{type === "income" ? "↓" : "↑"}</div>
                <p className={styles.emptyHead}>No transactions yet</p>
                <p className={styles.emptyText}>
                  {type === "income"
                    ? "Deposits and payments you receive will appear here."
                    : "Purchases, bills, and withdrawals will appear here."}
                </p>
                <div className={styles.emptyActions}>
                  {onImport && <button type="button" className={styles.btnPrimary} onClick={onImport}>Import statement</button>}
                  <button type="button" className={styles.btnGhost} onClick={() => onAdd(type)}>
                    Add {type === "income" ? "income" : "expense"}
                  </button>
                </div>
              </div>
            </section>
          ))}
        </div>
      ) : (<>
      <div className={styles.toolbar}>
        <div className={styles.search}>
          <span aria-hidden>⌕</span>
          <input type="search" placeholder="Filter this ledger…" value={query}
            onChange={(e) => setQuery(e.target.value)} aria-label="Filter transactions" />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category filter">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Account filter">
          <option value="">All accounts</option>
          {accounts.map((a) => <option key={a}>{a}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
          <option value="date-desc">Date · newest</option>
          <option value="date-asc">Date · oldest</option>
          <option value="amount-desc">Amount · high to low</option>
          <option value="amount-asc">Amount · low to high</option>
        </select>
        <select
          value={year}
          aria-label="Year"
          onChange={(e) => {
            const y = e.target.value;
            setYear(y);
            setDateFrom(y ? `${y}-01-01` : "");
            setDateTo(y ? `${y}-12-31` : "");
          }}
        >
          <option value="">All years</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <input className={styles.dateInput} type="date" aria-label="From date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setYear(""); }} />
        <input className={styles.dateInput} type="date" aria-label="To date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setYear(""); }} />
        <button type="button" className={`${styles.chip} ${reviewOnly ? styles.chipOn : ""}`}
          aria-pressed={reviewOnly} onClick={() => setReviewOnly((v) => !v)}>
          Needs review <span className={styles.chipCount}>{reviewCount}</span>
        </button>
        {filtered && (
          <span className={styles.filterNote}>
            Showing {visible.length} of {transactions.length}
            <button type="button" className={styles.linkBtn}
              onClick={() => { setQuery(""); setCategory(""); setAccount(""); setReviewOnly(false); setDateFrom(""); setDateTo(""); setYear(""); }}>Reset</button>
          </span>
        )}
      </div>

      <div className={styles.grid}>
        {(["income", "expenditure"] as const).map((type) => (
          <SpreadsheetColumn key={type} type={type} rows={type === "income" ? income : spend} sort={sort}
            categories={categories} onAdd={() => onAdd(type)} onUpdate={onUpdate} onDelete={onDelete} onMove={onMove}
            focusEditId={focusEditId} onFocusEditHandled={onFocusEditHandled} />
        ))}
      </div>

      <footer className={styles.summary} aria-live="polite">
        <Stat label={filtered ? "Filtered income" : "Total income"} value={formatCents(shownTotals.incomeCents)} tone="income" />
        <Stat label={filtered ? "Filtered expenditures" : "Total expenditures"} value={formatCents(shownTotals.expenditureCents)} tone="expense" />
        <Stat label={filtered ? "Filtered net" : "Net cash flow"} value={(shownTotals.netCents >= 0 ? "+" : "−") + formatCents(Math.abs(shownTotals.netCents))} tone={shownTotals.netCents >= 0 ? "income" : "expense"} />
        <div className={styles.summarySpacer} />
        <Stat label="Needs review" value={`${reviewCount} ${reviewCount === 1 ? "row" : "rows"}`} tone={reviewCount ? "warn" : undefined} />
        <Stat label="Transactions" value={String(transactions.length)} />
      </footer>
      </>)}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "income" | "expense" | "warn" }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <strong className={`${styles.statValue} ${tone ? styles[tone] : ""}`}>{value}</strong>
    </div>
  );
}
