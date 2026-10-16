import type { ReactNode } from "react";
import styles from "./AppShell.module.css";

type NavId = "ledger" | "import" | "categories" | "export";

type Props = {
  active: NavId;
  onNavigate: (id: NavId) => void;
  savedLabel: string;
  savedRecently: boolean;
  savedOk?: boolean;
  reviewCount?: number;
  children: ReactNode;
  onImportClick?: () => void;
  onExportClick?: () => void;
};

const NAV: { id: NavId; label: string; glyph: string }[] = [
  { id: "ledger", label: "Ledger", glyph: "▤" },
  { id: "import", label: "Import statement", glyph: "↥" },
  { id: "categories", label: "Categories & rules", glyph: "≡" },
  { id: "export", label: "Export", glyph: "↧" },
];

export function AppShell({
  active, onNavigate, savedLabel, savedRecently, savedOk = false, reviewCount = 0,
  children, onImportClick, onExportClick,
}: Props) {
  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden>SD</span>
          <div>
            <p className={styles.brandName}>Statement Desk</p>
            <p className={styles.brandTag}>Private · local only</p>
          </div>
        </div>
        <p className={styles.navHeading}>Workspace</p>
        <nav className={styles.nav} aria-label="Primary">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.navItem} ${active === item.id ? styles.navItemActive : ""}`}
              aria-current={active === item.id ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <span className={styles.glyph} aria-hidden>{item.glyph}</span>
              {item.label}
              {item.id === "ledger" && reviewCount > 0 && (
                <span className={styles.navBadge} title="Rows needing review">{reviewCount}</span>
              )}
            </button>
          ))}
        </nav>
        <div className={styles.sidebarFoot}>
          <span className={styles.lockDot} aria-hidden /> Stored on this computer
          <br />No account · No cloud · No tracking
        </div>
      </aside>

      <header className={styles.topbar}>
        <div className={styles.crumbs}>
          <span className={styles.crumbRoot}>Statement Desk</span>
          <span className={styles.crumbSep}>/</span>
          <h1 className={styles.topbarTitle}>{NAV.find((n) => n.id === active)?.label}</h1>
        </div>
        <div className={styles.topbarActions}>
          <span className={`${styles.saved} ${savedOk ? styles.savedOk : ""} ${savedRecently ? styles.savedPulse : ""}`} aria-live="polite">
            <span className={styles.savedDot} aria-hidden />{savedLabel}
          </span>
          <button type="button" className={styles.btn} onClick={onExportClick}>Export ▾</button>
          <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={onImportClick}>
            Import statement
          </button>
        </div>
      </header>

      <main className={styles.main}>{children}</main>
    </div>
  );
}

export type { NavId };
