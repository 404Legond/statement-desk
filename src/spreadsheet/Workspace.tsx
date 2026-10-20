import { useEffect, useMemo, useState } from "react";
import type { Transaction, TransactionType } from "../types";
import { DEFAULT_CATEGORIES } from "../categories/defaults";
import { SpreadsheetColumn, type SortKey } from "./SpreadsheetColumn";
import { formatMoney } from "./format";
import { totals } from "./engine";
import styles from "./Workspace.module.css";

type Props = {
  transactions: Transaction[];
  onAdd: (type: TransactionType) => void;
  onUpdate: (t: Transaction) => void;
  onDelete: (ids: string[]) => void;
  onMove: (ids: string[]) => void;
  onImport?: () => void;
  /** Optional query from the shell search bar. */
  globalQuery?: string;
  /** After manual Add, focus the new row's description cell. */
  focusEditId?: string | null;
  onFocusEditHandled?: () => void;
};

export function Workspace({ transactions, onAdd, onUpdate, onDelete, onMove, onImport, globalQuery = "", focusEditId = null, onFocusEditHandled }: Props) {
  const [query, setQuery] = useState(globalQuery);
  const [category, setCategory] = useState("");
  const [account, setAccount] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("date-desc");

  useEffect(() => {
    setQuery(globalQuery);
  }, [globalQuery]);

  const accounts = useMemo(
    () => [...new Set(transactions.map((t) => t.account).filter(Boolean))] as string[],
    [transactions],
  );
  const categories = useMemo(
    () => [...new Set([...DEFAULT_CATEGORIES.map((c) => c.name), ...transactions.map((t) => t.category)])].filter(Boolean),
    [transactions],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter(
      (t) =>
        (!q || t.description.toLowerCase().includes(q) || t.amount.toFixed(2).includes(q) || (t.category || "").toLowerCase().includes(q)) &&
        (!category || t.category === category) &&
        (!account || t.account === account) &&
        (!reviewOnly || t.needsReview),
    );
  }, [transactions, query, category, account, reviewOnly]);

  const income = visible.filter((t) => t.type === "income");
  const spend = visible.filter((t) => t.type === "expenditure");
  const { income: allIncome, expenditure: allSpend } = totals(transactions);
  const net = allIncome - allSpend;
  const reviewCount = transactions.filter((t) => t.needsReview).length;
  const filtered = visible.length !== transactions.length;

  return (
    <div className={styles.workspace}>
      {transactions.length === 0 ? (
        <div className={styles.grid}>
          {(["income", "expenditure"] as const).map((type) => (
            <section key={type} className={styles.emptyPanel} aria-label={type === "income" ? "Income" : "Expenditures"}>
              <h2 className={styles.emptyTitle}>{type === "income" ? "Income" : "Expenditures"}</h2>
              <div className={styles.emptyBody}>
                <div className={`${styles.emptyMark} ${type === "income" ? styles.emptyIn : styles.emptyOut}`} aria-hidden>
                  {type === "income" ? (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M7 10l5-5 5 5" /></svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M7 14l5 5 5-5" /></svg>
                  )}
                </div>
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
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" placeholder="Filter this ledger…" value={query}
            onChange={(e) => setQuery(e.target.value)} aria-label="Filter transactions" />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category filter">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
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
        <button type="button" className={`${styles.chip} ${reviewOnly ? styles.chipOn : ""}`}
          aria-pressed={reviewOnly} onClick={() => setReviewOnly((v) => !v)}>
          Needs review <span className={styles.chipCount}>{reviewCount}</span>
        </button>
        {filtered && (
          <span className={styles.filterNote}>
            Showing {visible.length} of {transactions.length}
            <button type="button" className={styles.linkBtn}
              onClick={() => { setQuery(""); setCategory(""); setAccount(""); setReviewOnly(false); }}>Reset</button>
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
        <Stat label="Total income" value={formatMoney(allIncome)} tone="income" />
        <Stat label="Total expenditures" value={formatMoney(allSpend)} tone="expense" />
        <Stat label="Net cash flow" value={(net >= 0 ? "+" : "−") + formatMoney(Math.abs(net))} tone={net >= 0 ? "income" : "expense"} />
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
