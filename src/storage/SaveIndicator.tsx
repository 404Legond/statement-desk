import type { SaveStatus } from "./autosave";
import styles from "./SaveIndicator.module.css";

/**
 * Quiet status chip — “Saved” when the ledger is durable, “Saving…” while flushing,
 * and an error + Retry if a write fails. No “Autosave on” chrome.
 */
export function SaveIndicator({
  status,
  onRetry,
}: {
  status: SaveStatus;
  lastSavedAt?: string | null;
  onRetry?: () => void;
}) {
  if (status === "idle") return null;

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

  if (status === "saving") {
    return (
      <span className={`${styles.chip} ${styles.busy}`} role="status">
        Saving…
      </span>
    );
  }

  return (
    <span className={`${styles.chip} ${styles.ok}`} role="status">
      Saved
    </span>
  );
}
