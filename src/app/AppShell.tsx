import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { initials, useProfile } from "../profile/profile";
import { ProfileSheet } from "../profile/ProfileSheet";
import styles from "./AppShell.module.css";

type NavId = "home" | "ledger" | "import" | "categories" | "export";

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

const PINNED: { id: NavId; label: string; tone: "green" | "teal" | "navy" | "blue" }[] = [
  { id: "ledger", label: "Ledger", tone: "green" },
  { id: "import", label: "Import", tone: "teal" },
  { id: "categories", label: "Categories", tone: "navy" },
  { id: "export", label: "Export", tone: "blue" },
];

function Icon({ name }: { name: string }) {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "plus":
      return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>;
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
  active, onNavigate, savedLabel, savedRecently, savedOk = false, saveState = "idle", onRetrySave, reviewCount = 0,
  children, onImportClick, searchQuery = "", onSearchChange, onAdd,
}: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const createBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [profileOpen, setProfileOpen] = useState(false);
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
  ];
  const pageTitle =
    active === "home" ? "Home"
    : active === "ledger" ? "Ledger"
    : active === "import" ? "Import statement"
    : active === "categories" ? "Categories & rules"
    : "Export";
  const pageSub =
    active === "ledger" ? "Income and expenditures — edit cells inline, flag rows for review."
    : active === "import" ? "Drop a statement. Extraction runs on this device — nothing is uploaded."
    : active === "categories" ? "Suggest-only rules never overwrite a category you already set."
    : active === "export" ? "Downloads are generated in this browser. Nothing is uploaded."
    : null;

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.brandBlock}>
          <span className={styles.mark} aria-hidden>
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
              <rect width="32" height="32" rx="8" fill="#17324D" />
              <rect x="5.5" y="6.5" width="9.5" height="19" rx="1.6" fill="#F4FBF3" />
              <rect x="17" y="6.5" width="9.5" height="19" rx="1.6" fill="#FFF5F5" />
              <rect x="7.4" y="10" width="5.6" height="1.5" rx="0.75" fill="#2CA01C" />
              <rect x="7.4" y="13.2" width="5.6" height="1.5" rx="0.75" fill="#2CA01C" />
              <rect x="7.4" y="16.4" width="3.6" height="1.5" rx="0.75" fill="#8FCB86" />
              <rect x="18.9" y="10" width="5.6" height="1.5" rx="0.75" fill="#D64545" />
              <rect x="18.9" y="13.2" width="5.6" height="1.5" rx="0.75" fill="#D64545" />
              <rect x="18.9" y="16.4" width="3.6" height="1.5" rx="0.75" fill="#E7A8A8" />
            </svg>
          </span>
          <span className={styles.wordmark}>Statement Desk</span>
          <span className={styles.brandRule} aria-hidden />
          <button type="button" className={styles.workspace} aria-haspopup="dialog" onClick={() => setProfileOpen(true)}>
            <span className={styles.workspaceName}>{profile.workspaceName || "Personal workspace"}</span>
            <Icon name="chevron" />
          </button>
        </div>

        <label className={styles.search}>
          <Icon name="search" />
          <input
            ref={searchRef}
            type="search"
            placeholder="Search transactions, accounts, and categories"
            value={searchQuery}
            onChange={(e) => onSearchChange?.(e.target.value)}
            aria-label="Search transactions"
          />
          <kbd className={styles.kbd} aria-hidden>/</kbd>
        </label>

        <div className={styles.topbarRight}>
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
          <button type="button" className={`${styles.iconBtn} ${profileOpen ? styles.iconBtnActive : ""}`}
            aria-label="Settings" title="Settings" aria-haspopup="dialog" onClick={() => setProfileOpen(true)}>
            <Icon name="gear" />
          </button>
          <button type="button" className={styles.avatar} onClick={() => setProfileOpen(true)}
            aria-label={profile.displayName ? `Profile: ${profile.displayName}` : "Set up profile"}
            title={profile.displayName || "Set your name"}>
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
                    onClick={() => setCreateOpen((o) => !o)}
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
                      <p className={styles.createMenuLabel} id="sd-create-label">New</p>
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

        <p className={styles.pinnedLabel}>Apps</p>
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
          <button
            type="button"
            className={`${styles.navItem} ${profileOpen ? styles.navItemActive : ""}`}
            onClick={() => setProfileOpen(true)}
            aria-label="Customize workspace"
            title="Customize"
          >
            <span className={styles.navIcon} aria-hidden><Icon name="customize" /></span>
            <span className={styles.navLabel}>Customize</span>
          </button>
          <p className={styles.privacyHint}><span className={styles.privacyDot} aria-hidden />Private · local only</p>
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
      {profileOpen && <ProfileSheet profile={profile} onClose={() => setProfileOpen(false)} />}
    </div>
  );
}

export type { NavId };
