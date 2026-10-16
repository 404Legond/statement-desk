import type { ReactNode } from "react";
import styles from "./AppShell.module.css";

type NavId = "ledger" | "import" | "categories" | "export";

type Props = {
  active: NavId;
  onNavigate: (id: NavId) => void;
  savedLabel: string;
  savedRecently: boolean;
  children: ReactNode;
  onImportClick?: () => void;
  onExportClick?: () => void;
};

const NAV: { id: NavId; label: string }[] = [
  { id: "ledger", label: "Ledger" },
  { id: "import", label: "Import statement" },
  { id: "categories", label: "Categories & rules" },
  { id: "export", label: "Export" },
];

export function AppShell({
  active,
  onNavigate,
  savedLabel,
  savedRecently,
  children,
  onImportClick,
  onExportClick,
}: Props) {
  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <p className={styles.brandName}>Statement Desk</p>
          <p className={styles.brandTag}>Private · local only</p>
        </div>
        <nav className={styles.nav} aria-label="Primary">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.navItem} ${
                active === item.id ? styles.navItemActive : ""
              }`}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <p className={styles.sidebarFoot}>
          Data stays on this computer. No login. No cloud.
        </p>
      </aside>

      <header className={styles.topbar}>
        <h1 className={styles.topbarTitle}>
          {NAV.find((n) => n.id === active)?.label ?? "Statement Desk"}
        </h1>
        <div className={styles.topbarActions}>
          <span
            className={`${styles.saved} ${
              savedRecently ? styles.savedPulse : ""
            }`}
            aria-live="polite"
          >
            {savedLabel}
          </span>
          <button
            type="button"
            className={styles.btn}
            onClick={onExportClick}
          >
            Export
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={onImportClick}
          >
            Import statement
          </button>
        </div>
      </header>

      <main className={styles.main}>{children}</main>
    </div>
  );
}

export type { NavId };
