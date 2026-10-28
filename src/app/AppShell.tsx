import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AccountMenu, type AccountIntent } from "../profile/AccountMenu";
import { initials, useProfile } from "../profile/profile";
import { ProfileSheet } from "../profile/ProfileSheet";
import styles from "./AppShell.module.css";

type NavId = "home" | "ledger" | "import" | "categories" | "taxes" | "export";

type Props = {
  active: NavId;
  onNavigate: (id: NavId) => void;
  savedLabel: string;
  savedRecently: boolean;
  savedOk?: boolean;
  /** Write status: "saving" while IndexedDB writes are in flight, "error" when one failed. */
  saveState?: "idle" | "saving" | "error";
  onRetrySave?: () => void;
  reviewCount?: number;
  children: ReactNode;
  onImportClick?: () => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  onAdd?: (type: "income" | "expenditure") => void;
};

const TOP_NAV: { id: NavId | "create"; label: string; icon: "plus" | "home" }[] = [
  { id: "create", label: "Create", icon: "plus" },
  { id: "home", label: "Home", icon: "home" },
];

const PINNED: { id: NavId; label: string; tone: "green" | "teal" | "navy" | "blue" | "amber" }[] = [
  { id: "ledger", label: "Ledger", tone: "green" },
  { id: "import", label: "Import", tone: "teal" },
  { id: "categories", label: "Categories", tone: "navy" },
  { id: "taxes", label: "Taxes", tone: "amber" },
  { id: "export", label: "Export", tone: "blue" },
];

function Icon({ name }: { name: string }) {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "plus":
      return <svg {...common} width={24} height={24}><circle cx="12" cy="12" r="9" strokeWidth={1.6} /><path d="M12 8v8M8 12h8" strokeWidth={2} /></svg>;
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
    case "taxes":
      return <svg {...common}><path d="M6 3h9l3 3v15H6z" /><path d="M15 3v4h4" /><path d="M8 12h8M8 16h5" /></svg>;
    case "search":
      return <svg {...common} width={18} height={18}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>;
    case "help":
      return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.2 2.4c-.7.3-1.2.9-1.2 1.6V14" /><circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" /></svg>;
    case "customize":
      return <svg {...common}><path d="M4 8h10M18 8h2M14 6v4M4 16h4M10 16h10M8 14v4" /></svg>;
    case "chevron":
      return <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>;
    default:
      return null;
  }
}

export function AppShell({
  active, onNavigate, savedLabel, savedRecently, savedOk = false, saveState = "idle", onRetrySave, reviewCount = 0,
  children, onImportClick, searchQuery = "", onSearchChange, onAdd,
}: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const createBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [accountOpen, setAccountOpen] = useState(false);
  const [settingsIntent, setSettingsIntent] = useState<AccountIntent | null>(null);
  const avatarRef = useRef<HTMLButtonElement>(null);
  const profile = useProfile();
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || t.closest("input,textarea,select,[contenteditable=true]")) return;
      e.preventDefault(); searchRef.current?.focus();
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, []);
  const avatarText = initials(profile.displayName);
  useLayoutEffect(() => {
    if (!createOpen) return;
    const place = () => {
      const r = createBtnRef.current?.getBoundingClientRect();
      if (!r) return;
      const sidebar = createBtnRef.current?.closest("aside")?.getBoundingClientRect();
      const left = (sidebar ? sidebar.right : r.right) + 8;
      const h = menuRef.current?.offsetHeight ?? 200;
      const top = Math.max(8, Math.min(r.top, window.innerHeight - h - 8));
      setMenuPos({ left, top });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [createOpen]);
  useEffect(() => {
    if (!createOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (createRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setCreateOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setCreateOpen(false); createBtnRef.current?.focus(); }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    menuRef.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [createOpen]);
  const runCreate = (fn: () => void) => { setCreateOpen(false); fn(); };
  const CREATE_ITEMS: { label: string; icon: string; run: () => void }[] = [
    { label: "Import statement", icon: "import", run: () => (onImportClick ? onImportClick() : onNavigate("import")) },
    { label: "Add income", icon: "ledger", run: () => (onAdd ? onAdd("income") : onNavigate("ledger")) },
    { label: "Add expense", icon: "ledger", run: () => (onAdd ? onAdd("expenditure") : onNavigate("ledger")) },
    { label: "Export", icon: "export", run: () => onNavigate("export") },
    { label: "Tax summary", icon: "taxes", run: () => onNavigate("taxes") },
  ];
  const pageTitle =
    active === "home" ? "Home"
    : active === "ledger" ? "Ledger"
    : active === "import" ? "Import statement"
    : active === "categories" ? "Categories & rules"
    : active === "taxes" ? "Tax summary"
    : "Export";
  const pageSub =
    active === "ledger" ? "Income and expenditures — edit cells inline, flag rows for review."
    : active === "import" ? "Drop a CSV or PDF. Extraction runs on this device — nothing is uploaded."
    : active === "categories" ? "Suggest-only rules never overwrite a category you already set."
    : active === "taxes" ? "Year totals by tax line. Unspecified rows are not deducted."
    : active === "export" ? "Downloads are generated in this browser. Nothing is uploaded."
    : null;

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.brandBlock}>
          <span className={styles.mark} aria-hidden>SD</span>
          <button type="button" className={styles.workspace} aria-haspopup="dialog" onClick={() => { setAccountOpen(false); setSettingsIntent("settings"); }}>
            <span className={styles.workspaceName}>{profile.workspaceName || "Personal workspace"}</span>
            <Icon name="chevron" />
          </button>
        </div>

        <label className={styles.search}>
          <Icon name="search" />
          <input
            ref={searchRef}
            type="search"
            placeholder="Search transactions, merchants, and more"
            value={searchQuery}
            onChange={(e) => onSearchChange?.(e.target.value)}
            aria-label="Search transactions"
          />
          <kbd className={styles.kbd} aria-hidden>/</kbd>
        </label>

        <div className={styles.topbarRight}>
          {(savedLabel || saveState !== "idle") && (
            <>
              <span
                className={`${styles.saved} ${saveState === "idle" && savedOk ? styles.savedOk : ""} ${saveState === "idle" && savedRecently ? styles.savedPulse : ""} ${saveState === "saving" ? styles.savedBusy : ""} ${saveState === "error" ? styles.savedError : ""}`}
                role="status"
                aria-live="polite"
              >
                <span className={styles.savedDot} aria-hidden />
                {savedLabel}
                {saveState === "error" && onRetrySave && (
                  <button type="button" className={styles.savedRetry} onClick={onRetrySave}>Retry</button>
                )}
              </span>
              <span className={styles.topbarDivider} aria-hidden />
            </>
          )}
          <button
            ref={avatarRef}
            type="button"
            className={`${styles.avatar} ${accountOpen ? styles.avatarOpen : ""}`}
            aria-haspopup="menu"
            aria-expanded={accountOpen}
            aria-label={profile.displayName ? `Profile: ${profile.displayName}` : "Set up profile"}
            title={profile.displayName || "Set your name"}
            onClick={() => { setCreateOpen(false); setAccountOpen((open) => !open); }}
          >
            {avatarText || <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>}
          </button>
        </div>
      </header>

      <aside className={styles.sidebar} aria-label="Primary">
        <nav className={styles.navTop}>
          {TOP_NAV.map((item) => {
            if (item.id === "create") {
              return (
                <div key="create" className={styles.createWrap} ref={createRef}>
                  <button
                    ref={createBtnRef}
                    type="button"
                    className={`${styles.navItem} ${styles.navCreate} ${createOpen ? styles.navItemActive : ""}`}
                    aria-haspopup="menu"
                    aria-expanded={createOpen}
                    title="Create"
                    aria-label="Create"
                    onClick={() => { setAccountOpen(false); setCreateOpen((o) => !o); }}
                  >
                    <span className={styles.navIcon} aria-hidden><Icon name="plus" /></span>
                    <span className={styles.navLabel}>Create</span>
                  </button>
                  {createOpen && (
                    createPortal(<div ref={menuRef} className={styles.createMenu} role="menu" aria-label="Create"
                      style={{ left: menuPos.left, top: menuPos.top }}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                        e.preventDefault();
                        const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]"));
                        const i = items.indexOf(document.activeElement as HTMLButtonElement);
                        const n = (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
                        items[n]?.focus();
                      }}>
                      {CREATE_ITEMS.map((ci) => (
                        <button key={ci.label} type="button" role="menuitem" className={styles.createItem}
                          onClick={() => runCreate(ci.run)}>
                          <span className={styles.createItemIcon} aria-hidden><Icon name={ci.icon} /></span>
                          <span className={styles.createItemLabel}>{ci.label}</span>
                        </button>
                      ))}
                    </div>, document.body)
                  )}
                </div>
              );
            }
            const isActive = item.id === active;
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.navItem} ${isActive ? styles.navItemActive : ""}`}
                aria-current={isActive ? "page" : undefined}
                title={item.label}
                onClick={() => onNavigate("home")}
              >
                <span className={styles.navIcon} aria-hidden><Icon name={item.icon} /></span>
                <span className={styles.navLabel}>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <nav className={styles.navPinned}>
          {PINNED.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.navItem} ${active === item.id ? styles.navItemActive : ""}`}
              aria-current={active === item.id ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
              title={item.label}
            >
              <span className={`${styles.pinDot} ${styles[`tone_${item.tone}`]}`} aria-hidden>
                <Icon name={item.id} />
              </span>
              <span className={styles.navLabel}>{item.label}</span>
              {item.id === "ledger" && reviewCount > 0 ? (
                <span className={styles.navBadge} aria-label={`${reviewCount} needs review`}>
                  {reviewCount > 99 ? "99+" : reviewCount}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className={styles.sidebarFoot}>
          <p className={styles.privacyHint}>Private · local only</p>
        </div>
      </aside>

      <main className={styles.main} data-page={active}>
        {active !== "home" && (
          <div className={styles.pageHead}>
            <div>
              <h1 className={styles.pageTitle}>{pageTitle}</h1>
              {pageSub ? <p className={styles.pageSub}>{pageSub}</p> : null}
            </div>
          </div>
        )}
        {children}
      </main>
      {accountOpen && (
        <AccountMenu
          profile={profile}
          anchorRef={avatarRef}
          onClose={() => setAccountOpen(false)}
          onSelect={(intent) => { setAccountOpen(false); setSettingsIntent(intent); }}
        />
      )}
      {settingsIntent && (
        <ProfileSheet profile={profile} intent={settingsIntent} onClose={() => setSettingsIntent(null)} />
      )}
    </div>
  );
}

export type { NavId };
