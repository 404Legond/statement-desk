import type { SaveStatus } from "./autosave";
import styles from "./SaveIndicator.module.css";

/**
 * Silent by default — ledger autosaves without chrome.
 * Only surfaces when a write fails so the user can retry.
 */
export function SaveIndicator({
  status,
  onRetry,
}: {
  status: SaveStatus;
  lastSavedAt?: string | null;
  onRetry?: () => void;
}) {
  if (status !== "error") return null;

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
