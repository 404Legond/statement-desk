import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { AvatarPickError, resizeAvatarFile } from "./avatar";
import { initials, saveProfile, type Profile } from "./profile";
import styles from "./ProfileSheet.module.css";
import { StorageSection } from "./StorageSection";

/** Compact account dialog — name, workspace, photo; backup stays collapsed. */
export function ProfileSheet({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const [name, setName] = useState(profile.displayName);
  const [ws, setWs] = useState(profile.workspaceName);
  const [avatar, setAvatar] = useState(profile.avatarDataUrl);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const dirty =
    name.trim() !== profile.displayName ||
    ws.trim() !== profile.workspaceName ||
    avatar !== profile.avatarDataUrl;

  useEffect(() => {
    nameRef.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);

  const persist = (next: { displayName: string; workspaceName: string; avatarDataUrl: string }) => {
    saveProfile(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    persist({ displayName: name, workspaceName: ws, avatarDataUrl: avatar });
  };

  const applyAvatar = (dataUrl: string) => {
    setAvatar(dataUrl);
    setPhotoErr(null);
    persist({ displayName: name, workspaceName: ws, avatarDataUrl: dataUrl });
  };

  const onPickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(true);
    setPhotoErr(null);
    try {
      applyAvatar(await resizeAvatarFile(file));
    } catch (err) {
      const msg =
        err instanceof AvatarPickError ? err.message : "Could not use that image.";
      setPhotoErr(msg);
    } finally {
      setPhotoBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removePhoto = () => {
    applyAvatar("");
  };

  const mark = initials(name) || "?";

  return createPortal(
    <div
      className={styles.backdrop}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="sd-settings-title">
        <header className={styles.header}>
          <h2 id="sd-settings-title" className={styles.title}>
            Profile
          </h2>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <form id="sd-settings-form" className={styles.body} onSubmit={submit}>
          <section className={styles.section} aria-labelledby="sd-settings-profile">
            <div className={styles.photoRow}>
              <span className={styles.avatarLg} aria-hidden>
                {avatar ? (
                  <img src={avatar} alt="" className={styles.avatarImg} />
                ) : (
                  mark
                )}
              </span>
              <div className={styles.photoMeta}>
                <h3 id="sd-settings-profile" className={styles.sectionTitle}>
                  {name.trim() || "Your profile"}
                </h3>
                <p className={styles.helper}>Photo and name shown in the top bar.</p>
                <div className={styles.photoActions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={photoBusy}
                    onClick={() => fileRef.current?.click()}
                  >
                    {photoBusy ? "Working…" : avatar ? "Change photo" : "Add photo"}
                  </button>
                  {avatar ? (
                    <button type="button" className={styles.textBtn} onClick={removePhoto}>
                      Remove
                    </button>
                  ) : null}
                </div>
                {photoErr ? (
                  <p className={styles.errText} role="alert">
                    {photoErr}
                  </p>
                ) : null}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  hidden
                  onChange={(e) => void onPickPhoto(e.target.files?.[0])}
                />
              </div>
            </div>

            <label className={styles.field}>
              <span className={styles.label}>Name</span>
              <input
                ref={nameRef}
                value={name}
                maxLength={60}
                placeholder="Full name"
                autoComplete="name"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Workspace</span>
              <input
                value={ws}
                maxLength={60}
                placeholder="Personal workspace"
                autoComplete="organization"
                onChange={(e) => setWs(e.target.value)}
              />
            </label>
          </section>

          <div className={styles.backupWrap}>
            <button
              type="button"
              className={styles.backupToggle}
              aria-expanded={backupOpen}
              onClick={() => setBackupOpen((o) => !o)}
            >
              <span className={styles.backupToggleLabel}>Backup &amp; restore</span>
              <span className={styles.backupChevron} data-open={backupOpen || undefined} aria-hidden>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </span>
            </button>
            {backupOpen ? <StorageSection compact /> : null}
          </div>
        </form>

        <footer className={styles.footer}>
          <span className={styles.status} aria-live="polite">
            {dirty ? "Unsaved changes" : ""}
          </span>
          <div className={styles.footerActions}>
            <button type="button" className={styles.secondary} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" form="sd-settings-form" className={styles.primary} disabled={!dirty}>
              Save
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
