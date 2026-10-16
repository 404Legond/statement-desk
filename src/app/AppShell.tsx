import type { ReactNode } from "react";
import styles from "./AppShell.module.css";

type NavId = "home" | "ledger" | "import" | "categories" | "export";

type Props = {
  active: NavId;
  onNavigate: (id: NavId) => void;
  savedLabel: string;
  savedRecently: boolean;
  savedOk?: boolean;
  reviewCount?: number;
  children: ReactNode;
  onImportClick?: () => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
};

const TOP_NAV: { id: NavId | "create" | "bookmarks" | "feed"; label: string; icon: "plus" | "bookmark" | "home" | "feed" }[] = [
  { id: "create", label: "Create", icon: "plus" },
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark" },
  { id: "home", label: "Home", icon: "home" },
  { id: "feed", label: "Feed", icon: "feed" },
];

const PINNED: { id: NavId; label: string; tone: "green" | "teal" | "navy" | "blue" }[] = [
  { id: "ledger", label: "Ledger", tone: "green" },
  { id: "import", label: "Import", tone: "teal" },
  { id: "categories", label: "Categories", tone: "navy" },
  { id: "export", label: "Export", tone: "blue" },
];

function Icon({ name }: { name: string }) {
  const common = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "plus":
      return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></svg>;
    case "bookmark":
      return <svg {...common}><path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.5L6 20V5a1 1 0 0 1 1-1z" /></svg>;
    case "home":
      return <svg {...common}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
    case "feed":
      return <svg {...common}><path d="M5 19a2 2 0 0 1 2-2 12 12 0 0 1 12-12" /><path d="M5 13a8 8 0 0 1 8-8" /><circle cx="6" cy="18" r="1.5" fill="currentColor" stroke="none" /></svg>;
    case "ledger":
      return <svg {...common}><path d="M4 6h16M4 12h16M4 18h10" /><path d="M16 16l2 2 4-4" /></svg>;
    case "import":
      return <svg {...common}><path d="M12 3v12M8 11l4 4 4-4" /><path d="M4 19h16" /></svg>;
    case "categories":
      return <svg {...common}><path d="M4 6h16M4 12h10M4 18h14" /></svg>;
    case "export":
      return <svg {...common}><path d="M12 21V9M8 13l4-4 4 4" /><path d="M4 5h16" /></svg>;
    case "search":
      return <svg {...common} width={18} height={18}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>;
    case "help":
      return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.2 2.4c-.7.3-1.2.9-1.2 1.6V14" /><circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" /></svg>;
    case "gear":
      return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;
    case "customize":
      return <svg {...common}><path d="M4 8h10M18 8h2M14 6v4M4 16h4M10 16h10M8 14v4" /></svg>;
    case "chevron":
      return <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>;
    default:
      return null;
  }
}

export function AppShell({
  active, onNavigate, savedLabel, savedRecently, savedOk = false, reviewCount = 0,
  children, onImportClick, searchQuery = "", onSearchChange,
}: Props) {
  const pageTitle =
    active === "home" ? "Home"
    : active === "ledger" ? "Ledger"
    : active === "import" ? "Import statement"
    : active === "categories" ? "Categories & rules"
    : "Export";

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.brandBlock}>
          <span className={styles.mark} aria-hidden>SD</span>
          <button type="button" className={styles.workspace} aria-haspopup="listbox">
            <span className={styles.workspaceName}>Personal workspace</span>
            <Icon name="chevron" />
          </button>
        </div>

        <label className={styles.search}>
          <Icon name="search" />
          <input
            type="search"
            placeholder="Search transactions, merchants, categories…"
            value={searchQuery}
            onChange={(e) => onSearchChange?.(e.target.value)}
            aria-label="Search"
          />
        </label>

        <div className={styles.topbarRight}>
          <span
            className={`${styles.saved} ${savedOk ? styles.savedOk : ""} ${savedRecently ? styles.savedPulse : ""}`}
            aria-live="polite"
          >
            <span className={styles.savedDot} aria-hidden />
            {savedLabel}
          </span>
          <button type="button" className={styles.iconBtn} aria-label="Settings" title="Settings">
            <Icon name="gear" />
          </button>
          <button type="button" className={styles.iconBtn} aria-label="Help" title="Help">
            <Icon name="help" />
          </button>
          <span className={styles.avatar} aria-hidden title="Local user">U</span>
        </div>
      </header>

      <aside className={styles.sidebar} aria-label="Primary">
        <nav className={styles.navTop}>
          {TOP_NAV.map((item) => {
            const isCreate = item.id === "create";
            const isActive = item.id === active;
            const disabled = item.id === "bookmarks" || item.id === "feed";
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.navItem} ${isActive ? styles.navItemActive : ""} ${isCreate ? styles.navCreate : ""}`}
                aria-current={isActive ? "page" : undefined}
                disabled={disabled}
                title={disabled ? "Coming soon" : item.label}
                onClick={() => {
                  if (isCreate) onImportClick?.();
                  else if (item.id === "home") onNavigate("home");
                }}
              >
                <span className={styles.navIcon} aria-hidden><Icon name={item.icon} /></span>
                <span className={styles.navLabel}>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <p className={styles.pinnedLabel}>Pinned</p>
        <nav className={styles.navPinned}>
          {PINNED.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.navItem} ${active === item.id ? styles.navItemActive : ""}`}
              aria-current={active === item.id ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <span className={`${styles.pinDot} ${styles[`tone_${item.tone}`]}`} aria-hidden>
                <Icon name={item.id} />
              </span>
              <span className={styles.navLabel}>
                {item.label}
                {item.id === "ledger" && reviewCount > 0 && (
                  <span className={styles.navBadge}>{reviewCount}</span>
                )}
              </span>
            </button>
          ))}
        </nav>

        <div className={styles.sidebarFoot}>
          <button type="button" className={styles.navItem} disabled title="Coming soon">
            <span className={styles.navIcon} aria-hidden><Icon name="customize" /></span>
            <span className={styles.navLabel}>Customize</span>
          </button>
          <p className={styles.privacyHint}>Private · local only</p>
        </div>
      </aside>

      <main className={styles.main} data-page={active}>
        {active !== "home" && (
          <div className={styles.pageHead}>
            <h1 className={styles.pageTitle}>{pageTitle}</h1>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

export type { NavId };
