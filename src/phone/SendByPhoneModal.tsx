import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandMark } from "../brand/BrandMark";
import { HostSession, type HostStatus } from "./hostSession";
import { phoneUploadUrl } from "./transfer";
import { qrDataUrl } from "./qr";
import styles from "./SendByPhoneModal.module.css";

type Props = {
  onClose: () => void;
  onFile: (file: File) => void;
};

export function SendByPhoneModal({ onClose, onFile }: Props) {
  const [status, setStatus] = useState<HostStatus>({ phase: "starting" });
  const [qr, setQr] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const onFileRef = useRef(onFile);
  const onCloseRef = useRef(onClose);
  onFileRef.current = onFile;
  onCloseRef.current = onClose;

  useEffect(() => {
    const session = new HostSession();
    let finished = false;
    const off = session.onStatus((s) => {
      setStatus(s);
      if (s.phase === "waiting") {
        const url = phoneUploadUrl(s.peerId);
        setLink(url);
        void qrDataUrl(url).then(setQr).catch(() => setQr(null));
      }
      if (s.phase === "done" && !finished) {
        finished = true;
        onFileRef.current(s.file);
        session.close();
        onCloseRef.current();
      }
    });
    session.start();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      off();
      session.close();
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const statusLine =
    status.phase === "starting"
      ? "Starting secure link…"
      : status.phase === "waiting"
        ? "Waiting for your phone…"
        : status.phase === "connected"
          ? "Phone connected — pick a statement on your phone"
          : status.phase === "receiving"
            ? `Receiving ${status.name}… ${Math.round(status.progress * 100)}%`
            : status.phase === "error"
              ? status.message
              : "";

  return createPortal(
    <div
      className={styles.backdrop}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="sd-send-phone-title">
        <header className={styles.header}>
          <h2 id="sd-send-phone-title" className={styles.title}>
            Send by phone
          </h2>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.qrWrap}>
            {qr ? (
              <img src={qr} alt="QR code to open Send by phone on your mobile device" className={styles.qr} />
            ) : (
              <div className={styles.qrPlaceholder} aria-hidden>
                <BrandMark size={40} />
              </div>
            )}
          </div>
          <div className={styles.copy}>
            <p className={styles.lead}>Scan with your phone camera to open a mobile upload page.</p>
            <p className={styles.hint}>
              Your statement moves between this browser and your phone. Close this window to end the link.
            </p>
            <p
              className={status.phase === "error" ? styles.statusErr : styles.status}
              role="status"
              aria-live="polite"
            >
              {statusLine}
            </p>
            {link ? (
              <p className={styles.linkRow}>
                <span className={styles.linkLabel}>Or open on your phone</span>
                <code className={styles.linkCode}>{link}</code>
              </p>
            ) : null}
          </div>
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Cancel
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
