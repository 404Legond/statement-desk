import styles from "./ExportPanel.module.css";

const FORMATS = [
  "CSV",
  "XLSX (Excel-compatible)",
  "PDF summary",
  "JSON backup",
  "QuickBooks-compatible CSV",
] as const;

/** Export menu stub — formats land as local downloads only. */
export function ExportPanel() {
  return (
    <div className={styles.panel}>
      <h2>Export</h2>
      <p>
        Downloads are generated in the browser. Nothing is uploaded. Formats
        below are planned; buttons are disabled until exporters ship.
      </p>
      <ul className={styles.menu}>
        {FORMATS.map((label) => (
          <li key={label}>
            <button type="button" disabled>
              {label}
            </button>
          </li>
        ))}
      </ul>
      <pre className={styles.cli}>
        {`# Planned CLI (local)\nstatement-desk export --format csv --out ./ledger.csv`}
      </pre>
    </div>
  );
}
