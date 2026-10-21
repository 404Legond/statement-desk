import type { SaveStatus } from "./autosave";
import styles from "./SaveIndicator.module.css";

function fmtTime(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

/** Compact top-bar chip: Saving… / Saved 3:42 PM / Save failed. */
export function SaveIndicator({
  status,
  lastSavedAt,
  onRetry,
}: {
  status: SaveStatus;
  lastSavedAt: string | null;
  onRetry?: () => void;
}) {
  if (status === "idle" && !lastSavedAt) {
    return (
      <span className={styles.chip} title="Edits save automatically in this browser">
        Autosave on
      </span>
    );
  }
  if (status === "saving") {
    return (
      <span className={`${styles.chip} ${styles.busy}`} role="status">
        Saving…
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className={`${styles.chip} ${styles.err}`} role="alert">
        Save failed
        {onRetry ? (
          <button type="button" className={styles.retry} onClick={onRetry}>
            Retry
          </button>
        ) : null}
      </span>
    );
  }
  const t = fmtTime(lastSavedAt);
  return (
    <span className={`${styles.chip} ${styles.ok}`} role="status" title="Ledger is saved in this browser">
      {t ? `Saved ${t}` : "Saved"}
    </span>
  );
}
