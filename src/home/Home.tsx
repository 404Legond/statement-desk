import { firstName, useProfile } from "../profile/profile";
import { useMemo, type ReactNode } from "react";
import { amountCentsOf, formatCents } from "../money";
import type { Category, Transaction, TransactionType } from "../types";
import { hasRealTransactions, isRealTransaction } from "../storage/realData";
import type { NavId } from "../app/AppShell";
import styles from "./Home.module.css";

type Props = {
  transactions: Transaction[];
  categories?: Category[];
  onNavigate: (id: NavId) => void;
  onAdd: (type: TransactionType) => void;
};

type AccountRow = { name: string; balance: number; reviewed: boolean };

function greetingFor(now = new Date()): string {
  const h = now.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function monthLabel(ym: string): string {
  const m = Number(ym.slice(5, 7));
  return MONTHS[m - 1] ?? ym;
}
function shortDate(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return m && d ? `${MONTHS[m - 1]} ${d}` : iso;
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

/** Distinct geometric icons — not identical candy-circle glyphs */
function TileIcon({ kind }: { kind: string }) {
  const s = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (kind) {
    case "ledger":
      return <svg {...s}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>;
    case "import":
      return <svg {...s}><path d="M12 3v11" /><path d="M8 10l4 4 4-4" /><rect x="4" y="17" width="16" height="4" rx="1" /></svg>;
    case "categories":
      return <svg {...s}><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /></svg>;
    case "export":
      return <svg {...s}><path d="M12 21V10" /><path d="M8 14l4-4 4 4" /><rect x="4" y="3" width="16" height="4" rx="1" /></svg>;
    case "review":
      return <svg {...s}><path d="M12 9v4M12 17h.01" /><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /></svg>;
    case "cashflow":
      return <svg {...s}><path d="M4 18V6" /><path d="M4 18h14" /><path d="M7 14l3-3 2 2 5-5" /><path d="M14 8h3v3" /></svg>;
    default:
      return null;
  }
}

export function Home({ transactions, categories = [], onNavigate, onAdd }: Props) {
  const fname = firstName(useProfile().displayName);
  const real = useMemo(() => transactions.filter(isRealTransaction), [transactions]);
  const isEmpty = !hasRealTransactions(transactions);

  const stats = useMemo(() => {
    const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? (id || "Uncategorized");
    let income = 0;
    let spend = 0;
    for (const t of real) {
      const cents = amountCentsOf(t);
      if (t.type === "income") income += cents;
      else spend += cents;
    }
    const review = real.filter((t) => t.needsReview);
    const reviewAmt = review.reduce((s, t) => s + amountCentsOf(t), 0);
    const net = income - spend;

    const sorted = [...real].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const recent = sorted.slice(0, 6);
    const reviewQueue = sorted.filter((t) => t.needsReview).slice(0, 5);

    const byMonth = new Map<string, { income: number; spend: number }>();
    for (const t of real) {
      const m = (t.date || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(m)) continue;
      const cur = byMonth.get(m) ?? { income: 0, spend: 0 };
      const cents = amountCentsOf(t);
      if (t.type === "income") cur.income += cents; else cur.spend += cents;
      byMonth.set(m, cur);
    }
    // Fixed 6-month window ending at the latest transaction month (zero-filled gaps).
    const latest = [...byMonth.keys()].sort().pop();
    const months: { month: string; income: number; spend: number }[] = [];
    if (latest) {
      let y = Number(latest.slice(0, 4)), mo = Number(latest.slice(5, 7));
      for (let k = 0; k < 6; k++) {
        const key = `${y}-${String(mo).padStart(2, "0")}`;
        months.unshift({ month: key, ...(byMonth.get(key) ?? { income: 0, spend: 0 }) });
        if (--mo === 0) { mo = 12; y--; }
      }
    }
    const monthMax = Math.max(1, ...months.flatMap((m) => [m.income, m.spend]));

    const byCat = new Map<string, number>();
    for (const t of real) {
      if (t.type !== "expenditure") continue;
      const c = nameOf(t.category);
      byCat.set(c, (byCat.get(c) ?? 0) + amountCentsOf(t));
    }
    const topCats = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([name, amount]) => ({ name, amount }));
    const catMax = Math.max(1, ...topCats.map((c) => c.amount));

    const byAcct = new Map<string, number>();
    for (const t of real) {
      const key = t.account || "Unassigned";
      const signed = t.type === "income" ? amountCentsOf(t) : -amountCentsOf(t);
      byAcct.set(key, (byAcct.get(key) ?? 0) + signed);
    }
    const accounts: AccountRow[] = [...byAcct.entries()]
      .map(([name, balance]) => ({
        name,
        balance,
        reviewed: !real.some((t) => (t.account || "Unassigned") === name && t.needsReview),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      recent, reviewQueue, months, monthMax, topCats, catMax, income, spend, net,
      reviewCount: review.length, reviewAmt, accounts,
    };
  }, [real, categories]);

  const carousel = [
    { id: "ledger" as const, label: "Ledger", tone: "green", icon: "ledger" },
    { id: "import" as const, label: "Import statement", tone: "teal", icon: "import" },
    { id: "categories" as const, label: "Categories", tone: "navy", icon: "categories" },
    { id: "export" as const, label: "Export", tone: "blue", icon: "export" },
    { id: "ledger" as const, label: "Needs review", tone: "amber", icon: "review", review: true },
    { id: "ledger" as const, label: "Net cash flow", tone: "rose", icon: "cashflow" },
  ];

  if (isEmpty) {
    return (
      <div className={`${styles.home} ${styles.homeEmpty}`}>
        <header className={styles.hero}>
          <h1 className={styles.greeting}>{greetingFor()}{fname ? `, ${fname}` : ""}!</h1>
          <p className={styles.subtitle}>Your private workspace — everything stays on this device.</p>
        </header>

        <section className={styles.onboard} aria-labelledby="onboard-title">
          <div className={styles.onboardMain}>
            <IconCircle tone="teal"><TileIcon kind="import" /></IconCircle>
            <h2 id="onboard-title" className={styles.onboardTitle}>Bring in your first statement</h2>
            <p className={styles.onboardText}>
              Import a bank or card statement and we’ll sort every line into income and expenditures.
              Processing runs on this device — nothing is uploaded.
            </p>
            <div className={styles.onboardActions}>
              <button type="button" className={styles.btnPrimary} onClick={() => onNavigate("import")}>Import statement</button>
              <button type="button" className={styles.btnGhost} onClick={() => { onAdd("income"); onNavigate("ledger"); }}>Add income</button>
              <button type="button" className={styles.btnGhost} onClick={() => { onAdd("expenditure"); onNavigate("ledger"); }}>Add expense</button>
            </div>
          </div>
          <ol className={styles.steps}>
            <li><span className={styles.stepNum}>1</span><div><strong>Import</strong><span>Drop a statement file.</span></div></li>
            <li><span className={styles.stepNum}>2</span><div><strong>Review</strong><span>Confirm flagged rows and categories.</span></div></li>
            <li><span className={styles.stepNum}>3</span><div><strong>Export</strong><span>Download a clean spreadsheet.</span></div></li>
          </ol>
        </section>

        <div className={`${styles.insights} ${styles.insightsEmpty}`}>
          {[
            { t: "Income vs spend", m: "Cash flow by month will chart here after your first import.", icon: "cashflow", go: "import" as const },
            { t: "For review", m: "Rows that need a category will queue here for a quick pass.", icon: "review", go: "ledger" as const },
            { t: "Top spending", m: "Your biggest expense categories will rank here.", icon: "categories", go: "categories" as const },
            { t: "Accounts", m: "Balances by account land here once statements are in.", icon: "ledger", go: "ledger" as const },
          ].map((w) => (
            <section key={w.t} className={`${styles.widget} ${styles.widgetEmpty}`}>
              <p className={styles.cardEyebrow}>{w.t}</p>
              <div className={styles.emptyPrompt}>
                <span className={styles.emptyIcon} aria-hidden><TileIcon kind={w.icon} /></span>
                <p>{w.m}</p>
                <button type="button" className={styles.feedLink} onClick={() => onNavigate(w.go)}>
                  {w.go === "import" ? "Import statement" : w.go === "categories" ? "Open categories" : "Open ledger"}
                </button>
              </div>
            </section>
          ))}
        </div>

        <div className={styles.emptyLower}>
          <section className={styles.privacyBand} aria-labelledby="privacy-title">
            <h2 id="privacy-title" className={styles.bandTitle}>Private by design</h2>
            <ul className={styles.privacyList}>
              <li>Statements never leave this browser — no login, no cloud sync, no analytics.</li>
              <li>Text recognition, when ready, will run on-device from bundled assets only.</li>
              <li>You can erase everything from this device at any time.</li>
            </ul>
          </section>
          <section className={styles.quickBand} aria-label="Quick actions">
            <h2 className={styles.bandTitle}>Quick actions</h2>
            <div className={styles.quickGrid}>
              {[
                { label: "Import statement", hint: "PDF or image", id: "import" as const, icon: "import" },
                { label: "Open ledger", hint: "Income & spend", id: "ledger" as const, icon: "ledger" },
                { label: "Categories", hint: "Rules & labels", id: "categories" as const, icon: "categories" },
                { label: "Export", hint: "When you have data", id: "export" as const, icon: "export" },
              ].map((a) => (
                <button key={a.id} type="button" className={styles.quickTile} onClick={() => onNavigate(a.id)}>
                  <span className={styles.quickIcon} aria-hidden><TileIcon kind={a.icon} /></span>
                  <span className={styles.quickLabel}>{a.label}</span>
                  <span className={styles.quickHint}>{a.hint}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <section className={`${styles.widget} ${styles.recentEmpty}`} aria-labelledby="recent-empty-title">
          <div className={styles.widgetHead}>
            <p id="recent-empty-title" className={styles.cardEyebrow}>Recent transactions</p>
            <button type="button" className={styles.feedLink} onClick={() => onNavigate("import")}>Import statement</button>
          </div>
          <table className={styles.recentTable}>
            <thead>
              <tr><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th className={styles.num}>Amount</th></tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={5} className={styles.recentEmptyCell}>
                  No transactions yet — import a statement or add income and expenses manually.
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    );
  }

  return (
    <div className={styles.home}>
      {/* Hero — greeting first */}
      <header className={styles.hero}>
        <h1 className={styles.greeting}>{greetingFor()}{fname ? `, ${fname}` : ""}!</h1>
        <p className={styles.subtitle}>Your private workspace — everything stays on this device.</p>
      </header>

      {/* Primary hubs: enlarged icon tiles (QBO carousel rhythm) */}
      <div className={styles.carousel} role="navigation" aria-label="Shortcuts">
        {carousel.map((item, i) => (
          <button
            key={`${item.label}-${i}`}
            type="button"
            className={styles.tile}
            onClick={() => onNavigate(item.id)}
          >
            <IconCircle tone={item.tone}><TileIcon kind={item.icon} /></IconCircle>
            <span className={styles.tileLabel}>
              {item.label}
              {item.review && stats.reviewCount > 0 ? ` (${stats.reviewCount})` : ""}
            </span>
          </button>
        ))}
      </div>

      {/* Activity feed */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Activity feed</h2>
        </div>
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
                  : `${stats.reviewCount} ${stats.reviewCount === 1 ? "row" : "rows"} · ${formatCents(stats.reviewAmt)} flagged for a closer look.`}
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
                Income {formatCents(stats.income)} · Spend {formatCents(stats.spend)}.{" "}
                <strong className={stats.net >= 0 ? styles.pos : styles.neg}>
                  {stats.net >= 0 ? "+" : "−"}{formatCents(Math.abs(stats.net))}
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


      {/* Quiet create row — secondary to hubs / feed */}
      <div className={styles.actions} aria-label="Create">
        <button type="button" className={styles.actionPill} onClick={() => onNavigate("import")}>Import statement</button>
        <button type="button" className={styles.actionPill} onClick={() => onAdd("income")}>Add income</button>
        <button type="button" className={styles.actionPill} onClick={() => onAdd("expenditure")}>Add expense</button>
        <button type="button" className={styles.actionPill} onClick={() => onNavigate("export")}>Export</button>
      </div>

      {/* Glance + accounts — strong second band */}
      <div className={styles.glance}>
        <section className={styles.funnelCard}>
          <p className={styles.cardEyebrow}>Cash flow at a glance</p>
          <h2 className={styles.funnelTitle}>Track money in, money out, and what still needs a review.</h2>
          <div className={styles.funnelCols}>
            <div className={styles.funnelCol}>
              <p className={styles.funnelLabel}>Income</p>
              <p className={`${styles.funnelValue} ${styles.pos}`}>{formatCents(stats.income)}</p>
            </div>
            <div className={styles.funnelCol}>
              <p className={styles.funnelLabel}>Expenditures</p>
              <p className={`${styles.funnelValue} ${styles.neg}`}>{formatCents(stats.spend)}</p>
            </div>
            <div className={styles.funnelCol}>
              <p className={styles.funnelLabel}>Net</p>
              <p className={`${styles.funnelValue} ${stats.net >= 0 ? styles.pos : styles.neg}`}>
                {stats.net >= 0 ? "+" : "−"}{formatCents(Math.abs(stats.net))}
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
              {stats.net >= 0 ? "" : "−"}{formatCents(Math.abs(stats.net))}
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
                  {a.balance >= 0 ? "" : "−"}{formatCents(Math.abs(a.balance))}
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {/* Insight widgets — denser, cleaner */}
      <div className={styles.insights}>
        <section className={styles.widget}>
          <div className={styles.widgetHead}>
            <p className={styles.cardEyebrow}>Income vs spend</p>
            <span className={styles.legend}>
              <i className={styles.lgIn} /> In <i className={styles.lgOut} /> Out
            </span>
          </div>
          {stats.months.length === 0 ? (
            <p className={styles.accountEmpty}>No dated transactions yet.</p>
          ) : (
            <div className={styles.bars} role="img" aria-label="Monthly income and spending">
              {stats.months.map((m) => (
                <div key={m.month} className={styles.barGroup} title={`${monthLabel(m.month)}: in ${formatCents(m.income)}, out ${formatCents(m.spend)}`}>
                  <div className={styles.barPair}>
                    <span className={styles.barIn} style={{ height: `${(m.income / stats.monthMax) * 100}%` }} />
                    <span className={styles.barOut} style={{ height: `${(m.spend / stats.monthMax) * 100}%` }} />
                  </div>
                  <span className={styles.barLabel}>{monthLabel(m.month)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={styles.widget}>
          <div className={styles.widgetHead}>
            <p className={styles.cardEyebrow}>For review</p>
            <button type="button" className={styles.feedLink} onClick={() => onNavigate("ledger")}>Review all</button>
          </div>
          {stats.reviewQueue.length === 0 ? (
            <p className={styles.accountEmpty}>Nothing waiting — every row is categorized.</p>
          ) : (
            <ul className={styles.txList}>
              {stats.reviewQueue.map((t) => (
                <li key={t.id} className={styles.txRow}>
                  <span className={styles.reviewDot} aria-hidden />
                  <div className={styles.txMeta}>
                    <span className={styles.txDesc}>{t.description}</span>
                    <span className={styles.txSub}>{shortDate(t.date)} · {t.category || "Uncategorized"}</span>
                  </div>
                  <span className={`${styles.txAmt} ${t.type === "income" ? styles.pos : ""}`}>
                    {t.type === "income" ? "+" : "−"}{formatCents(amountCentsOf(t))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.widget}>
          <div className={styles.widgetHead}>
            <p className={styles.cardEyebrow}>Top spending</p>
            <button type="button" className={styles.feedLink} onClick={() => onNavigate("categories")}>Categories</button>
          </div>
          {stats.topCats.length === 0 ? (
            <p className={styles.accountEmpty}>No expenses yet.</p>
          ) : (
            <ul className={styles.catList}>
              {stats.topCats.map((c) => (
                <li key={c.name} className={styles.catRow}>
                  <div className={styles.catLine}>
                    <span className={styles.txDesc}>{c.name}</span>
                    <span className={styles.txAmt}>{formatCents(c.amount)}</span>
                  </div>
                  <span className={styles.catTrack}><span className={styles.catFill} style={{ width: `${(c.amount / stats.catMax) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className={`${styles.widget} ${styles.recent}`}>
        <div className={styles.widgetHead}>
          <p className={styles.cardEyebrow}>Recent transactions</p>
          <button type="button" className={styles.feedLink} onClick={() => onNavigate("ledger")}>View all</button>
        </div>
        {stats.recent.length === 0 ? (
          <p className={styles.accountEmpty}>No transactions yet — import a statement to get started.</p>
        ) : (
          <table className={styles.recentTable}>
            <thead>
              <tr><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th className={styles.num}>Amount</th></tr>
            </thead>
            <tbody>
              {stats.recent.map((t) => (
                <tr key={t.id}>
                  <td>{shortDate(t.date)}</td>
                  <td className={styles.tdDesc}>{t.description}{t.needsReview && <span className={styles.reviewChip}>Review</span>}</td>
                  <td>{t.category || "—"}</td>
                  <td>{t.account || "—"}</td>
                  <td className={`${styles.num} ${t.type === "income" ? styles.pos : ""}`}>
                    {t.type === "income" ? "+" : "−"}{formatCents(amountCentsOf(t))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

    </div>
  );
}
