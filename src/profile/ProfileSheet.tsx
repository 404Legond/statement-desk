import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { AccountIntent } from "./AccountMenu";
import { initials, saveProfile, type Profile } from "./profile";
import styles from "./ProfileSheet.module.css";
import { StorageSection } from "./StorageSection";

const SECTION_ID: Record<Exclude<AccountIntent, "profile" | "settings">, string> = {
  backup: "sd-backup",
  restore: "sd-restore",
  erase: "sd-erase",
};

/** Settings dialog — profile is stored only in this browser (localStorage). */
export function ProfileSheet({ profile, intent = "settings", onClose }: { profile: Profile; intent?: AccountIntent; onClose: () => void }) {
  const [name, setName] = useState(profile.displayName);
  const [ws, setWs] = useState(profile.workspaceName);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dirty = name.trim() !== profile.displayName || ws.trim() !== profile.workspaceName;

  useEffect(() => {
    switch (intent) {
      case "profile":
        nameRef.current?.focus();
        break;
      case "settings":
        dialogRef.current?.focus();
        break;
      case "backup":
      case "restore":
      case "erase": {
        const section = document.getElementById(SECTION_ID[intent]);
        section?.scrollIntoView({ block: "nearest" });
        section?.querySelector<HTMLButtonElement>("button")?.focus();
        break;
      }
      default: {
        const exhaustive: never = intent;
        return exhaustive;
      }
    }
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [intent, onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    saveProfile({ displayName: name, workspaceName: ws });
    setSavedAt(Date.now());
  };

  return createPortal(
    <div className={styles.backdrop} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="sd-settings-title" tabIndex={-1}>
        <header className={styles.header}>
          <h2 id="sd-settings-title" className={styles.title}>Settings</h2>
          <button type="button" className={styles.close} aria-label="Close settings" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <form id="sd-settings-form" className={styles.body} onSubmit={submit}>
          <section className={styles.section} aria-labelledby="sd-settings-profile">
            <div className={styles.sectionHead}>
              <h3 id="sd-settings-profile" className={styles.sectionTitle}>Profile</h3>
              <p className={styles.helper}>How you appear in the app. Stored only on this device.</p>
            </div>
            <div className={styles.identity}>
              <span className={styles.avatar} aria-hidden>{initials(name) || "?"}</span>
              <span className={styles.identityText}>
                <span className={styles.identityName}>{name.trim() || "No name set"}</span>
                <span className={styles.identityWs}>{ws.trim() || "Personal workspace"}</span>
              </span>
            </div>
            <label className={styles.field}>
              <span className={styles.label}>Your name</span>
              <input ref={nameRef} value={name} maxLength={60} placeholder="Full name" autoComplete="name"
                onChange={(e) => { setName(e.target.value); setSavedAt(null); }} />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Workspace name</span>
              <input value={ws} maxLength={60} placeholder="Personal workspace" autoComplete="organization"
                onChange={(e) => { setWs(e.target.value); setSavedAt(null); }} />
              <span className={styles.fieldHint}>Shown next to the logo in the top bar.</span>
            </label>
          </section>

          <section className={styles.section} aria-labelledby="sd-settings-privacy">
            <div className={styles.sectionHead}>
              <h3 id="sd-settings-privacy" className={styles.sectionTitle}>Data & privacy</h3>
              <p className={styles.helper}>
                Statements, transactions, and rules stay in this browser. Nothing is uploaded — no account, no cloud sync, no analytics.
              </p>
            </div>
            <ul className={styles.privacyList}>
              <li>Ledger data lives in IndexedDB on this device</li>
              <li>Profile name is localStorage only</li>
              <li>Exports are generated as local file downloads</li>
            </ul>
          </section>
        </form>
        <StorageSection />

        <footer className={styles.footer}>
          <span className={styles.status} aria-live="polite">
            {savedAt && !dirty ? "Saved on this device" : dirty ? "Unsaved changes" : ""}
          </span>
          <div className={styles.footerActions}>
            <button type="button" className={styles.secondary} onClick={onClose}>Cancel</button>
            <button type="submit" form="sd-settings-form" className={styles.primary} disabled={!dirty}>Save changes</button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
