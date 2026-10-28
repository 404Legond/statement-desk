import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandMark } from "../brand/BrandMark";
import { HostSession, type HostStatus } from "./hostSession";
import {
  createRelayRoom,
  downloadRelayFile,
  explainRelayFailure,
  phoneUploadUrl,
  pollRelayRoom,
  relayEnabled,
} from "./relay";
import { qrDataUrl } from "./qr";
import styles from "./SendByPhoneModal.module.css";

type Props = {
  onClose: () => void;
  onFile: (file: File) => void;
};

type UiStatus =
  | { phase: "starting" }
  | { phase: "waiting" }
  | { phase: "connected" }
  | { phase: "receiving"; progress: number; name: string }
  | { phase: "error"; message: string };

/** Receive a statement from a phone or another laptop into Import. */
export function SendByPhoneModal({ onClose, onFile }: Props) {
  const [status, setStatus] = useState<UiStatus>({ phase: "starting" });
  const [qr, setQr] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const onFileRef = useRef(onFile);
  const onCloseRef = useRef(onClose);
  onFileRef.current = onFile;
  onCloseRef.current = onClose;

  useEffect(() => {
    let cancelled = false;
    let peer: HostSession | null = null;
    let timer: number | undefined;
    let finished = false;

    const finish = (file: File) => {
      if (finished || cancelled) return;
      finished = true;
      onFileRef.current(file);
      onCloseRef.current();
    };

    const runRelay = async () => {
      setStatus({ phase: "starting" });
      const room = await createRelayRoom();
      if (cancelled) return;
      const url = phoneUploadUrl(room.id);
      setLink(url);
      try {
        setQr(await qrDataUrl(url));
      } catch {
        setQr(null);
      }
      setStatus({ phase: "waiting" });

      const tick = async () => {
        if (cancelled || finished) return;
        try {
          const st = await pollRelayRoom(room.id);
          if (cancelled || finished) return;
          if (st.status === "ready") {
            setStatus({ phase: "receiving", progress: 0.5, name: st.name });
            const file = await downloadRelayFile(room.id);
            setStatus({ phase: "receiving", progress: 1, name: st.name });
            finish(file);
            return;
          }
        } catch (e) {
          if (!cancelled) setStatus({ phase: "error", message: (e as Error).message });
          return;
        }
        timer = window.setTimeout(() => void tick(), 1200);
      };
      timer = window.setTimeout(() => void tick(), 1000);
    };

    const runPeer = () => {
      peer = new HostSession();
      peer.onStatus((s: HostStatus) => {
        if (cancelled) return;
        if (s.phase === "waiting") {
          const url = phoneUploadUrl(s.peerId);
          setLink(url);
          void qrDataUrl(url)
            .then((d) => !cancelled && setQr(d))
            .catch(() => setQr(null));
          setStatus({ phase: "waiting" });
        } else if (s.phase === "connected") {
          setStatus({ phase: "connected" });
        } else if (s.phase === "receiving") {
          setStatus({ phase: "receiving", progress: s.progress, name: s.name });
        } else if (s.phase === "done") {
          finish(s.file);
        } else if (s.phase === "error") {
          setStatus({ phase: "error", message: s.message });
        } else if (s.phase === "starting") {
          setStatus({ phase: "starting" });
        }
      });
      peer.start();
    };

    if (relayEnabled()) {
      void runRelay().catch((e) => {
        if (!cancelled) {
          setStatus({
            phase: "error",
            message: explainRelayFailure(e, "start the phone link"),
          });
        }
      });
    } else {
      runPeer();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      peer?.close();
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatus({ phase: "error", message: "Could not copy — select the link and copy manually." });
    }
  };

  const statusLine =
    status.phase === "starting"
      ? "Starting link…"
      : status.phase === "waiting"
        ? "Waiting for your other device…"
        : status.phase === "connected"
          ? "Connected — pick a statement on the other device"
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
            From another device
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
              <img src={qr} alt="QR code to open upload on another device" className={styles.qr} />
            ) : (
              <div className={styles.qrPlaceholder} aria-hidden>
                <BrandMark size={40} />
              </div>
            )}
          </div>
          <div className={styles.copy}>
            <p className={styles.lead}>Pull a statement from your phone or other laptop.</p>
            <ol className={styles.steps}>
              <li>
                <span className={styles.stepNum}>1</span>
                <span>On the other device, open the link (scan QR or paste it).</span>
              </li>
              <li>
                <span className={styles.stepNum}>2</span>
                <span>Choose the PDF or photo there and tap Send.</span>
              </li>
              <li>
                <span className={styles.stepNum}>3</span>
                <span>It lands in Import on this computer — nothing stays on the relay.</span>
              </li>
            </ol>
            <p className={styles.hint}>
              {relayEnabled()
                ? "Uses a short-lived private room. Close this window to cancel."
                : "Direct browser link (PeerJS). Both devices need network access. Close this window to end the link."}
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
                <span className={styles.linkLabel}>Link for the other device</span>
                <code className={styles.linkCode}>{link}</code>
              </p>
            ) : null}
          </div>
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.primaryBtn} disabled={!link} onClick={() => void copy()}>
            {copied ? "Copied" : "Copy link"}
          </button>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Cancel
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
