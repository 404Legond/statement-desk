import styles from "./ImportPanel.module.css";

const PIPELINE = [
  "Reading file",
  "Detecting pages",
  "Extracting text",
  "Finding transactions",
  "Checking totals",
  "Ready for review",
] as const;

/** Upload + processing UI stub. Extraction runs locally in a later milestone. */
export function ImportPanel() {
  return (
    <div className={styles.panel}>
      <h2>Import statement</h2>
      <p>
        Upload a PDF, JPG, or PNG. Processing stays on this device—nothing is
        sent to a server.
      </p>
      <div className={styles.drop} role="region" aria-label="File drop zone">
        Drop a statement here, or choose a file
        <br />
        <small>PDF · JPG · PNG · scanned images</small>
      </div>
      <ol className={styles.steps} aria-label="Processing stages">
        {PIPELINE.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className={styles.note}>
        Extraction and the review screen are next. This panel is a scaffold
        only.
      </p>
    </div>
  );
}
