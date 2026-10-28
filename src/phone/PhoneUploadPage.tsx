import { useEffect, useRef, useState } from "react";
import { BrandMark } from "../brand/BrandMark";
import { JoinSession, type JoinStatus } from "./joinSession";
import { isRelayRoomId, MAX_PHONE_BYTES } from "./transfer";
import { relayBase, uploadRelayFile } from "./relay";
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

function preferCameraCapture(): boolean {
  try {
    return window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

type Phase = "ready" | "sending" | "sent" | "connecting" | "error";

/** Upload page opened on phone or second laptop via ?send= */
export function PhoneUploadPage({ hostId }: { hostId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<JoinSession | null>(null);
  const useRelay = isRelayRoomId(hostId) && !!relayBase();
  const [phase, setPhase] = useState<Phase>(useRelay ? "ready" : "connecting");
  const [progress, setProgress] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (useRelay) return;
    const session = new JoinSession(hostId);
    sessionRef.current = session;
    const off = session.onStatus((s: JoinStatus) => {
      if (s.phase === "ready") setPhase("ready");
      else if (s.phase === "sending") {
        setPhase("sending");
        setProgress(s.progress);
      } else if (s.phase === "sent") setPhase("sent");
      else if (s.phase === "error") {
        setPhase("error");
        setErr(s.message);
      } else setPhase("connecting");
    });
    session.start();
    return () => {
      off();
      session.close();
      sessionRef.current = null;
    };
  }, [hostId, useRelay]);

  const pick = (f: File | undefined) => {
    setErr(null);
    if (!f) return;
    if (!allowed(f)) {
      setErr("Choose a PDF, JPG, or PNG.");
      return;
    }
    if (f.size > MAX_PHONE_BYTES) {
      setErr("That file is over 50 MB.");
      return;
    }
    setFile(f);
  };

  const send = async () => {
    if (!file) return;
    setErr(null);
    setPhase("sending");
    setProgress(0);
    try {
      if (useRelay) {
        setProgress(0.3);
        await uploadRelayFile(hostId, file);
        setProgress(1);
        setPhase("sent");
      } else {
        await sessionRef.current?.send(file);
      }
    } catch (e) {
      setPhase("error");
      setErr((e as Error).message || "Send failed.");
    }
  };

  const busy = phase === "sending" || phase === "connecting";
  const sent = phase === "sent";

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <BrandMark size={32} />
        <div>
          <p className={styles.brand}>Statement Desk</p>
          <p className={styles.sub}>Send to your other device</p>
        </div>
      </header>

      <main className={styles.main}>
        <h1 className={styles.title}>Upload a statement</h1>
        <p className={styles.lead}>
          Choose a PDF or photo here. It goes to the Statement Desk window that showed the QR or link — phone or laptop.
        </p>

        <button
          type="button"
          className={`${styles.drop}${dragOver ? ` ${styles.dropActive}` : ""}`}
          onClick={() => inputRef.current?.click()}
          disabled={busy || sent}
          onDragEnter={(e) => {
            e.preventDefault();
            if (!busy && !sent) setDragOver(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy && !sent) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (busy || sent) return;
            pick(e.dataTransfer.files?.[0]);
          }}
        >
          {file ? (
            <>
              <strong className={styles.fileName}>{file.name}</strong>
              <span className={styles.fileMeta}>{(file.size / 1024).toFixed(0)} KB · Click or drop to replace</span>
            </>
          ) : (
            <>
              <strong>Choose or drop a file</strong>
              <span className={styles.fileMeta}>PDF, JPG, or PNG · up to 50 MB</span>
            </>
          )}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          {...(preferCameraCapture() ? { capture: "environment" as const } : {})}
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          className={styles.primary}
          disabled={!file || phase === "connecting" || busy || sent}
          onClick={() => void send()}
        >
          {phase === "sending"
            ? `Sending… ${Math.round(progress * 100)}%`
            : sent
              ? "Sent — check the other device"
              : "Send to other device"}
        </button>

        <p className={err || phase === "error" ? styles.err : styles.status} role="status">
          {err
            ? err
            : phase === "connecting"
              ? "Connecting…"
              : phase === "ready"
                ? "Ready when you are."
                : phase === "sent"
                  ? "Transfer complete. You can close this tab."
                  : phase === "sending"
                    ? "Uploading…"
                    : ""}
        </p>
      </main>
    </div>
  );
}
