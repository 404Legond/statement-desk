import { useCallback, useState } from "react";
import { listTransactions } from "../storage/db";
import { downloadBlob } from "./download";
import { buildExport, type ExportFormat } from "./formats";
import styles from "./ExportPanel.module.css";

const MENU: { format: ExportFormat; label: string }[] = [
  { format: "csv", label: "CSV" },
  { format: "xlsx", label: "XLSX (Excel-compatible)" },
  { format: "pdf", label: "PDF summary" },
  { format: "json", label: "JSON backup" },
  { format: "qb-csv", label: "QuickBooks-compatible CSV" },
];

/** Export menu — all formats are local Blob downloads only. */
export function ExportPanel() {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const onExport = useCallback(async (format: ExportFormat) => {
    setBusy(format);
    setMessage(null);
    try {
      const txns = await listTransactions();
      const { blob, filename } = buildExport(format, txns);
      downloadBlob(blob, filename);
      setMessage(`Downloaded ${filename} (${txns.length} transactions).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(null);
    }
  }, []);

  return (
    <div className={styles.panel}>
      <h2>Export</h2>
      <p>
        Downloads are generated in this browser. Nothing is uploaded. Choose a
        format below.
      </p>
      <ul className={styles.menu}>
        {MENU.map(({ format, label }) => (
          <li key={format}>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void onExport(format)}
            >
              {busy === format ? "Preparing…" : label}
            </button>
          </li>
        ))}
      </ul>
      {message ? <p className={styles.status}>{message}</p> : null}
      <pre className={styles.cli}>
        {`# Local CLI (no network)\nnpx statement-desk export --format csv --in ./backup.json --out ./ledger.csv`}
      </pre>
    </div>
  );
}
