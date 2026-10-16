import { useMemo, type ReactNode } from "react";
import type { Transaction, TransactionType } from "../types";
import { formatMoney } from "../spreadsheet/format";
import type { NavId } from "../app/AppShell";
import styles from "./Home.module.css";

type Props = {
  transactions: Transaction[];
  onNavigate: (id: NavId) => void;
  onAdd: (type: TransactionType) => void;
  onClearDemo?: () => void;
};

type AccountRow = { name: string; balance: number; reviewed: boolean };

function greetingFor(now = new Date()): string {
  const h = now.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function IconCircle({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`${styles.iconCircle} ${styles[`ic_${tone}`]}`} aria-hidden>{children}</span>;
}

function Svg({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export function Home({ transactions, onNavigate, onAdd, onClearDemo }: Props) {
  const stats = useMemo(() => {
    const income = transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const spend = transactions.filter((t) => t.type === "expenditure").reduce((s, t) => s + t.amount, 0);
    const review = transactions.filter((t) => t.needsReview);
    const reviewAmt = review.reduce((s, t) => s + t.amount, 0);
    const net = income - spend;

    const byAcct = new Map<string, number>();
    for (const t of transactions) {
      const key = t.account || "Unassigned";
      const signed = t.type === "income" ? t.amount : -t.amount;
      byAcct.set(key, (byAcct.get(key) ?? 0) + signed);
    }
    const accounts: AccountRow[] = [...byAcct.entries()]
      .map(([name, balance]) => ({
        name,
        balance,
        reviewed: !transactions.some((t) => (t.account || "Unassigned") === name && t.needsReview),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return { income, spend, net, reviewCount: review.length, reviewAmt, accounts, hasDemo: transactions.some((t) => t.demo) };
  }, [transactions]);

  const carousel = [
    { id: "ledger" as const, label: "Ledger", tone: "green", path: "M4 6h16M4 12h16M4 18h10" },
    { id: "import" as const, label: "Import statement", tone: "teal", path: "M12 3v12M8 11l4 4 4-4M4 19h16" },
    { id: "categories" as const, label: "Categories", tone: "navy", path: "M4 6h16M4 12h10M4 18h14" },
    { id: "export" as const, label: "Export", tone: "blue", path: "M12 21V9M8 13l4-4 4 4M4 5h16" },
    { id: "ledger" as const, label: "Needs review", tone: "amber", path: "M12 9v4M12 17h.01M10.3 4.3L2.8 18a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z", review: true },
    { id: "ledger" as const, label: "Net cash flow", tone: "rose", path: "M3 17l6-6 4 4 8-8M14 7h7v7" },
  ];

  return (
    <div className={styles.home}>
      {stats.hasDemo && (
        <div className={styles.demoBar} role="status">
          <span className={styles.demoTag}>Sample data</span>
          Demo transactions so you can explore the workspace. Import a statement anytime.
          {onClearDemo && (
            <button type="button" className={styles.linkBtn} onClick={onClearDemo}>Clear sample data</button>
          )}
        </div>
      )}

      <h1 className={styles.greeting}>{greetingFor()}!</h1>

      {/* App carousel */}
      <div className={styles.carousel} role="navigation" aria-label="Shortcuts">
        {carousel.map((item, i) => (
          <button
            key={`${item.label}-${i}`}
            type="button"
            className={styles.pill}
            onClick={() => onNavigate(item.id)}
          >
            <IconCircle tone={item.tone}><Svg d={item.path} size={16} /></IconCircle>
            <span>
              {item.label}
              {item.review && stats.reviewCount > 0 ? ` (${stats.reviewCount})` : ""}
            </span>
          </button>
        ))}
      </div>

      {/* Business feed */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          <span className={styles.sparkle} aria-hidden>
            <svg width={16} height={16} viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.5 6.5L20 10l-6.5 1.5L12 18l-1.5-6.5L4 10l6.5-1.5L12 2z" /></svg>
          </span>
          Activity feed
        </h2>
        <div className={styles.feedRow}>
          <article className={styles.feedCard}>
            <div className={styles.feedIcon} aria-hidden>
              <Svg d="M8 6h8M8 10h8M8 14h5M6 3h12a1 1 0 0 1 1 1v16l-4-2-4 2-4-2-4 2V4a1 1 0 0 1 1-1z" />
            </div>
            <div className={styles.feedBody}>
              <h3 className={styles.feedHeading}>Needs review</h3>
              <p className={styles.feedText}>
                {stats.reviewCount === 0
                  ? "All transactions look categorized. Nice work."
                  : `${stats.reviewCount} ${stats.reviewCount === 1 ? "row" : "rows"} · ${formatMoney(stats.reviewAmt)} flagged for a closer look.`}
              </p>
              <button type="button" className={styles.feedLink} onClick={() => onNavigate("ledger")}>
                {stats.reviewCount ? "Review all" : "Open ledger"}
              </button>
            </div>
          </article>

          <article className={styles.feedCard}>
            <div className={styles.feedIcon} aria-hidden>
              <Svg d="M3 17l6-6 4 4 8-8M14 7h7v7" />
            </div>
            <div className={styles.feedBody}>
              <h3 className={styles.feedHeading}>Net cash flow</h3>
              <p className={styles.feedText}>
                Income {formatMoney(stats.income)} · Spend {formatMoney(stats.spend)}.{" "}
                <strong className={stats.net >= 0 ? styles.pos : styles.neg}>
                  {stats.net >= 0 ? "+" : "−"}{formatMoney(Math.abs(stats.net))}
                </strong>
                {" "}this period.
              </p>
              <button type="button" className={styles.feedLink} onClick={() => onNavigate("ledger")}>
                View ledger
              </button>
            </div>
          </article>

          <article className={styles.feedCard}>
            <div className={styles.feedIcon} aria-hidden>
              <Svg d="M12 3v12M8 11l4 4 4-4M4 19h16" />
            </div>
            <div className={styles.feedBody}>
              <h3 className={styles.feedHeading}>Import a statement</h3>
              <p className={styles.feedText}>
                Drop a PDF or image. Extraction runs on this device — nothing is uploaded.
              </p>
              <button type="button" className={styles.feedLink} onClick={() => onNavigate("import")}>
                Import statement
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* Create actions */}
      <div className={styles.actions}>
        <button type="button" className={styles.actionPill} onClick={() => onNavigate("import")}>Import statement</button>
        <button type="button" className={styles.actionPill} onClick={() => { onAdd("income"); onNavigate("ledger"); }}>Add income</button>
        <button type="button" className={styles.actionPill} onClick={() => { onAdd("expenditure"); onNavigate("ledger"); }}>Add expense</button>
        <button type="button" className={styles.actionPill} onClick={() => onNavigate("export")}>Export</button>
        <button type="button" className={styles.showAll} onClick={() => onNavigate("ledger")}>Show all</button>
      </div>

      {/* Glance + accounts */}
      <div className={styles.glance}>
        <section className={styles.funnelCard}>
          <p className={styles.cardEyebrow}>Cash flow at a glance</p>
          <h2 className={styles.funnelTitle}>Track money in, money out, and what still needs a review.</h2>
          <div className={styles.funnelCols}>
            <div className={styles.funnelCol}>
              <p className={styles.funnelLabel}>Income</p>
              <p className={`${styles.funnelValue} ${styles.pos}`}>{formatMoney(stats.income)}</p>
              <button type="button" className={styles.funnelCta} onClick={() => { onAdd("income"); onNavigate("ledger"); }}>
                Add income
              </button>
            </div>
            <div className={styles.funnelCol}>
              <p className={styles.funnelLabel}>Expenditures</p>
              <p className={`${styles.funnelValue} ${styles.neg}`}>{formatMoney(stats.spend)}</p>
            </div>
            <div className={styles.funnelCol}>
              <p className={styles.funnelLabel}>Net</p>
              <p className={`${styles.funnelValue} ${stats.net >= 0 ? styles.pos : styles.neg}`}>
                {stats.net >= 0 ? "+" : "−"}{formatMoney(Math.abs(stats.net))}
              </p>
            </div>
            <div className={styles.funnelCol}>
              <p className={styles.funnelLabel}>Needs review</p>
              <p className={styles.funnelValue}>{stats.reviewCount}</p>
            </div>
          </div>
        </section>

        <aside className={styles.accountsCard}>
          <div className={styles.accountsHead}>
            <p className={styles.cardEyebrow}>Accounts</p>
            <button type="button" className={styles.feedLink} onClick={() => onNavigate("ledger")}>Open ledger</button>
          </div>
          <p className={styles.accountsBalance}>
            <span>Net across accounts</span>
            <strong className={stats.net >= 0 ? styles.pos : styles.neg}>
              {stats.net >= 0 ? "" : "−"}{formatMoney(Math.abs(stats.net))}
            </strong>
          </p>
          <ul className={styles.accountList}>
            {stats.accounts.length === 0 && (
              <li className={styles.accountEmpty}>No accounts yet — import a statement to get started.</li>
            )}
            {stats.accounts.map((a) => (
              <li key={a.name} className={styles.accountRow}>
                <span className={styles.accountMark} aria-hidden>{a.name.charAt(0)}</span>
                <div className={styles.accountMeta}>
                  <span className={styles.accountName}>{a.name}</span>
                  {a.reviewed ? (
                    <span className={styles.reviewed}><span className={styles.check} aria-hidden>✓</span> Reviewed</span>
                  ) : (
                    <span className={styles.needsAttn}>Needs review</span>
                  )}
                </div>
                <span className={`${styles.accountBal} ${a.balance >= 0 ? styles.pos : styles.neg}`}>
                  {a.balance >= 0 ? "" : "−"}{formatMoney(Math.abs(a.balance))}
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
