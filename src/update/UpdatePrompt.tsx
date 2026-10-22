import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { applyUpdate } from "./applyUpdate";
import { formatUpdateLabel, type VersionInfo } from "./appVersion";
import { checkForUpdate } from "./checkForUpdate";
import { dismissUpdate } from "./sessionRestore";
import styles from "./UpdatePrompt.module.css";

type Props = {
  nav?: string;
  searchQuery?: string;
  /** Flush pending ledger writes before applying the update. */
  flush?: () => Promise<void>;
  /** How often to poll (ms). Default 3 minutes. */
  intervalMs?: number;
};

type Phase = "hidden" | "prompt" | "updating";

/**
 * Small non-blocking prompt when a newer ordered build is on the host.
 * Never auto-refreshes — user must press Update.
 */
function resolveInterval(override?: number): number {
  if (typeof override === "number" && override > 0) return override;
  try {
    const q = Number(new URLSearchParams(window.location.search).get("sdUpdateMs"));
    if (Number.isFinite(q) && q >= 1000) return q;
  } catch {
    /* ignore */
  }
  // Default 60s so a fresh deploy surfaces quickly on an already-open tab.
  return 60 * 1000;
}

export function UpdatePrompt({ nav, searchQuery, flush, intervalMs }: Props) {
  const [phase, setPhase] = useState<Phase>("hidden");
  const [remote, setRemote] = useState<VersionInfo | null>(null);
  const pollEvery = resolveInterval(intervalMs);

  const poll = useCallback(async (signal?: AbortSignal) => {
    // Dev HMR already updates modules; still allow forced checks via ?sdUpdateMs=
    const force = pollEvery < 60_000;
    if (import.meta.env.DEV && !force) return;
    const result = await checkForUpdate(signal);
    if (signal?.aborted) return;
    if (result.status === "available") {
      setRemote(result.remote);
      setPhase((p) => (p === "updating" ? p : "prompt"));
    }
  }, [pollEvery]);

  useEffect(() => {
    const ac = new AbortController();
    void poll(ac.signal);
    const id = window.setInterval(() => void poll(ac.signal), pollEvery);
    const onVis = () => {
      if (document.visibilityState === "visible") void poll(ac.signal);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      ac.abort();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [poll, pollEvery]);

  const onUpdate = async () => {
    if (!remote) return;
    setPhase("updating");
    try {
      await applyUpdate({ remote, nav, searchQuery, flush });
    } catch {
      setPhase("prompt");
    }
  };

  const onLater = () => {
    if (remote) dismissUpdate(remote.build);
    setPhase("hidden");
    setRemote(null);
  };

  if (phase === "hidden" || !remote) return null;

  return createPortal(
    <div className={styles.wrap} role="status" aria-live="polite">
      <div className={styles.card}>
        <div className={styles.copy}>
          <p className={styles.title}>Would you like to update?</p>
          <p className={styles.meta}>{formatUpdateLabel(remote)}</p>
          <p className={styles.hint}>Your ledger stays in this browser.</p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            disabled={phase === "updating"}
            onClick={() => void onUpdate()}
          >
            {phase === "updating" ? "Updating…" : "Update"}
          </button>
          <button
            type="button"
            className={styles.secondary}
            disabled={phase === "updating"}
            onClick={onLater}
          >
            Not now
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
