import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { initials, saveProfile, type Profile } from "./profile";
import styles from "./ProfileSheet.module.css";

export function ProfileSheet({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const [name, setName] = useState(profile.displayName);
  const [ws, setWs] = useState(profile.workspaceName);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameRef.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  const update = (n: string, w: string) => { setName(n); setWs(w); saveProfile({ displayName: n, workspaceName: w }); };
  return createPortal(
    <div className={styles.backdrop} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="sd-profile-title">
        <div className={styles.head}>
          <span className={styles.bigAvatar} aria-hidden>{initials(name) || "?"}</span>
          <div>
            <h2 id="sd-profile-title" className={styles.title}>Profile</h2>
            <p className={styles.sub}>Stored only on this device.</p>
          </div>
        </div>
        <label className={styles.field}>
          <span>Your name</span>
          <input ref={nameRef} value={name} maxLength={60} placeholder="e.g. Alex Rivera"
            onChange={(e) => update(e.target.value, ws)} />
        </label>
        <label className={styles.field}>
          <span>Workspace name</span>
          <input value={ws} maxLength={60} placeholder="Personal workspace"
            onChange={(e) => update(name, e.target.value)} />
        </label>
        <div className={styles.foot}>
          <span className={styles.saved}>Saved automatically</span>
          <button type="button" className={styles.done} onClick={onClose}>Done</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
