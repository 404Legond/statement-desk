import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { initials, type Profile } from "./profile";
import styles from "./AccountMenu.module.css";

export type AccountIntent = "profile" | "settings" | "backup" | "restore" | "erase";

type Item = { intent: AccountIntent; label: string; icon: IconName; danger?: boolean };
type IconName = "user" | "gear" | "backup" | "restore" | "trash";

const GROUPS: Item[][] = [
  [
    { intent: "profile", label: "Profile", icon: "user" },
    { intent: "settings", label: "Settings", icon: "gear" },
  ],
  [
    { intent: "backup", label: "Back up data", icon: "backup" },
    { intent: "restore", label: "Restore", icon: "restore" },
  ],
  [
    { intent: "erase", label: "Erase all data", icon: "trash", danger: true },
  ],
];

const MENU_WIDTH = 280;
const VIEWPORT_GAP = 8;

function Icon({ name }: { name: IconName }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  switch (name) {
    case "user":
      return <svg {...common}><circle cx="12" cy="8" r="3.2" /><path d="M5 19.5a7 7 0 0 1 14 0" /></svg>;
    case "gear":
      return <svg {...common}><path d="M4 8h9M17 8h3M14 6v4M4 16h3M11 16h9M8 14v4" /></svg>;
    case "backup":
      return <svg {...common}><path d="M12 16V4M8 8l4-4 4 4" /><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg>;
    case "restore":
      return <svg {...common}><path d="M12 8v8M8 12l4 4 4-4" /><path d="M4 8V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2" /></svg>;
    case "trash":
      return <svg {...common}><path d="M4 7h16M9 7V5h6v2M8 7l1 13h6l1-13" /></svg>;
    default: {
      const exhaustive: never = name;
      return exhaustive;
    }
  }
}

function placeMenu(anchor: HTMLElement, menu: HTMLElement): { left: number; top: number } {
  const rect = anchor.getBoundingClientRect();
  const height = menu.offsetHeight;
  const width = MENU_WIDTH;
  let left = rect.right - width;
  left = Math.max(VIEWPORT_GAP, Math.min(left, window.innerWidth - width - VIEWPORT_GAP));
  let top = rect.bottom + VIEWPORT_GAP;
  if (top + height > window.innerHeight - VIEWPORT_GAP) {
    const above = rect.top - height - VIEWPORT_GAP;
    top = above >= VIEWPORT_GAP ? above : Math.max(VIEWPORT_GAP, window.innerHeight - height - VIEWPORT_GAP);
  }
  return { left, top };
}

/** Account popover anchored to the top-bar avatar. Actions open the existing settings dialog. */
export function AccountMenu({
  profile,
  anchorRef,
  onClose,
  onSelect,
}: {
  profile: Profile;
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onSelect: (intent: AccountIntent) => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const name = profile.displayName.trim();
  const letters = initials(name);

  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current;
      const menu = menuRef.current;
      if (!anchor || !menu) return;
      setPos(placeMenu(anchor, menu));
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef]);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        anchorRef.current?.focus();
        onClose();
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [anchorRef, onClose]);

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]"));
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "Home" ? 0
      : e.key === "End" ? items.length - 1
      : (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  return createPortal(
    <div
      ref={menuRef}
      className={styles.menu}
      role="menu"
      aria-label="Account"
      style={{ left: pos.left, top: pos.top }}
      onKeyDown={onMenuKey}
    >
      <div className={styles.header}>
        <span className={styles.avatar} aria-hidden>
          {letters || <Icon name="user" />}
        </span>
        <span className={styles.identity}>
          <span className={styles.name}>{name || "No name set"}</span>
          <span className={styles.caption}>{profile.workspaceName || "Personal workspace"}</span>
        </span>
      </div>
      {GROUPS.map((group) => (
        <div key={group[0].intent} className={styles.group} role="group">
          {group.map((item) => (
            <button
              key={item.intent}
              type="button"
              role="menuitem"
              className={`${styles.item} ${item.danger ? styles.danger : ""}`}
              onClick={() => onSelect(item.intent)}
            >
              <span className={styles.icon} aria-hidden><Icon name={item.icon} /></span>
              <span className={styles.label}>{item.label}</span>
            </button>
          ))}
        </div>
      ))}
    </div>,
    document.body,
  );
}
