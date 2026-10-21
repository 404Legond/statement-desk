import { useEffect, useRef, useState } from "react";
import { BrandMark } from "../brand/BrandMark";
import { JoinSession, type JoinStatus } from "./joinSession";
import { MAX_PHONE_BYTES } from "./transfer";
import styles from "./PhoneUploadPage.module.css";

const ACCEPT = "application/pdf,image/jpeg,image/png,image/jpg,.pdf,.jpg,.jpeg,.png";

function allowed(file: File): boolean {
  const t = file.type.toLowerCase();
  const n = file.name.toLowerCase();
  return (
    t === "application/pdf" ||
    t === "image/jpeg" ||
    t === "image/png" ||
    n.endsWith(".pdf") ||
    n.endsWith(".jpg") ||
    n.endsWith(".jpeg") ||
    n.endsWith(".png")
  );
}

export function PhoneUploadPage({ hostId }: { hostId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<JoinSession | null>(null);
  const [status, setStatus] = useState<JoinStatus>({ phase: "starting" });
  const [file, setFile] = useState<File | null>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);

  useEffect(() => {
    const session = new JoinSession(hostId);
    sessionRef.current = session;
    const off = session.onStatus(setStatus);
    session.start();
    return () => {
      off();
      session.close();
      sessionRef.current = null;
    };
  }, [hostId]);

  const pick = (f: File | undefined) => {
    setLocalErr(null);
    if (!f) return;
    if (!allowed(f)) {
      setLocalErr("Choose a PDF, JPG, or PNG.");
      return;
    }
    if (f.size > MAX_PHONE_BYTES) {
      setLocalErr("That file is over 50 MB.");
      return;
    }
    setFile(f);
  };

  const send = () => {
    if (!file) return;
    void sessionRef.current?.send(file);
  };

  const ready = status.phase === "ready";
  const sending = status.phase === "sending";
  const sent = status.phase === "sent";
  const err = status.phase === "error" ? status.message : localErr;

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <BrandMark size={32} />
        <div>
          <p className={styles.brand}>Statement Desk</p>
          <p className={styles.sub}>Send to your computer</p>
        </div>
      </header>

      <main className={styles.main}>
        <h1 className={styles.title}>Upload a statement</h1>
        <p className={styles.lead}>
          Choose a PDF or photo of your bank statement. It goes to the Statement Desk window that showed the QR code.
        </p>

        <button
          type="button"
          className={styles.drop}
          onClick={() => inputRef.current?.click()}
          disabled={sending || sent}
        >
          {file ? (
            <>
              <strong className={styles.fileName}>{file.name}</strong>
              <span className={styles.fileMeta}>{(file.size / 1024).toFixed(0)} KB · Tap to replace</span>
            </>
          ) : (
            <>
              <strong>Choose file</strong>
              <span className={styles.fileMeta}>PDF, JPG, or PNG · up to 50 MB</span>
            </>
          )}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          capture="environment"
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          className={styles.primary}
          disabled={!file || !ready || sending || sent}
          onClick={send}
        >
          {sending
            ? `Sending… ${Math.round(status.progress * 100)}%`
            : sent
              ? "Sent — check your computer"
              : "Send to computer"}
        </button>

        <p className={err ? styles.err : styles.status} role="status">
          {err
            ? err
            : status.phase === "starting" || status.phase === "connecting"
              ? "Connecting to your computer…"
              : status.phase === "ready"
                ? "Connected. Ready when you are."
                : status.phase === "sent"
                  ? "Transfer complete. You can close this tab."
                  : ""}
        </p>
      </main>
    </div>
  );
}
