import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandMark } from "../brand/BrandMark";
import { encryptBackup } from "../storage/backup";
import { exportBackupData } from "../storage/db";
import {
  claimWorkspaceUrl,
  createRelayRoom,
  explainRelayFailure,
  relayEnabled,
  uploadRelayFile,
} from "./relay";
import { qrDataUrl } from "./qr";
import styles from "./SendByPhoneModal.module.css";

type Props = { onClose: () => void };

type Phase = "form" | "uploading" | "ready" | "error";

/** Push an encrypted workspace backup to another device via the ephemeral relay. */
export function SendWorkspaceModal({ onClose }: Props) {
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [phase, setPhase] = useState<Phase>("form");
  const [err, setErr] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const mismatch = pass2.length > 0 && pass !== pass2;
  const canSend = relayEnabled() && pass.length >= 8 && pass === pass2 && phase === "form";

  const start = async () => {
    if (!canSend) return;
    setErr(null);
    setPhase("uploading");
    try {
      const room = await createRelayRoom();
      const data = await exportBackupData();
      const text = await encryptBackup(data, pass);
      const file = new File(
        [text],
        `statement-desk-workspace-${new Date().toISOString().slice(0, 10)}.json`,
        { type: "application/json" },
      );
      await uploadRelayFile(room.id, file);
      const url = claimWorkspaceUrl(room.id);
      setLink(url);
      try {
        setQr(await qrDataUrl(url));
      } catch {
        setQr(null);
      }
      setPhase("ready");
    } catch (e) {
      setPhase("error");
      setErr(explainRelayFailure(e, "prepare the transfer"));
    }
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErr("Could not copy — select the link and copy manually.");
    }
  };

  return createPortal(
    <div
      className={styles.backdrop}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="sd-send-workspace-title">
        <header className={styles.header}>
          <h2 id="sd-send-workspace-title" className={styles.title}>
            Send workspace to another device
          </h2>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className={styles.body}>
          {phase === "form" || phase === "error" || phase === "uploading" ? (
            <div className={styles.copy} style={{ maxWidth: "40ch", textAlign: "left", width: "100%" }}>
              <p className={styles.lead} style={{ textAlign: "left" }}>
                Package this browser’s ledger and open it on your other laptop.
              </p>
              <p className={styles.hint} style={{ textAlign: "left" }}>
                Always encrypted. The file sits in a short-lived private room until the other device claims it once — then it’s deleted.
              </p>
              {!relayEnabled() ? (
                <p className={styles.statusErr} role="alert">
                  Cross-device send needs the phone relay. Run <code>npm run phone-relay</code> and set{" "}
                  <code>VITE_PHONE_RELAY</code>, or open this app with <code>?relay=…</code>.
                </p>
              ) : (
                <>
                  <label className={styles.fieldBlock}>
                    <span className={styles.linkLabel}>Passphrase</span>
                    <input
                      className={styles.textInput}
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      value={pass}
                      onChange={(e) => setPass(e.target.value)}
                      placeholder="At least 8 characters"
                      disabled={phase === "uploading"}
                    />
                  </label>
                  <label className={styles.fieldBlock}>
                    <span className={styles.linkLabel}>Confirm</span>
                    <input
                      className={styles.textInput}
                      type="password"
                      autoComplete="new-password"
                      value={pass2}
                      onChange={(e) => setPass2(e.target.value)}
                      disabled={phase === "uploading"}
                    />
                  </label>
                  {mismatch ? <p className={styles.statusErr}>Passphrases don’t match</p> : null}
                  <p className={styles.hint} style={{ textAlign: "left" }}>
                    Tell the other laptop the same passphrase. It is never stored on the relay.
                  </p>
                </>
              )}
              {phase === "uploading" ? (
                <p className={styles.status} role="status">
                  Encrypting and uploading…
                </p>
              ) : null}
              {err ? (
                <p className={styles.statusErr} role="alert">
                  {err}
                </p>
              ) : null}
            </div>
          ) : (
            <>
              <div className={styles.qrWrap}>
                {qr ? (
                  <img src={qr} alt="QR code to claim this workspace on another device" className={styles.qr} />
                ) : (
                  <div className={styles.qrPlaceholder} aria-hidden>
                    <BrandMark size={40} />
                  </div>
                )}
              </div>
              <div className={styles.copy}>
                <p className={styles.lead}>Open this link on your other laptop</p>
                <p className={styles.hint}>
                  Scan the QR, or copy the link into the other browser. You’ll enter the passphrase there, then confirm restore.
                </p>
                <p className={styles.status} role="status">
                  Waiting for the other device to claim…
                </p>
                {link ? (
                  <p className={styles.linkRow}>
                    <span className={styles.linkLabel}>Claim link</span>
                    <code className={styles.linkCode}>{link}</code>
                  </p>
                ) : null}
              </div>
            </>
          )}
        </div>

        <footer className={styles.footer}>
          {phase === "ready" ? (
            <button type="button" className={styles.primaryBtn} onClick={() => void copy()}>
              {copied ? "Copied" : "Copy link"}
            </button>
          ) : (
            <button type="button" className={styles.primaryBtn} disabled={!canSend} onClick={() => void start()}>
              Create link
            </button>
          )}
          <button type="button" className={styles.secondary} onClick={onClose}>
            {phase === "ready" ? "Done" : "Cancel"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
