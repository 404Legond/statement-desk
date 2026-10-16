import { useCallback, useEffect, useState } from "react";
import { listTransactions } from "../storage/db";
import { downloadBlob } from "./download";
import { buildExport, type ExportFormat } from "./formats";
import styles from "./ExportPanel.module.css";

const MENU: {
  format: ExportFormat;
  label: string;
  detail: string;
  primary?: boolean;
}[] = [
  {
    format: "csv",
    label: "CSV",
    detail: "Flat ledger · Date, Description, Amount, Type, Category",
  },
  {
    format: "xlsx",
    label: "XLSX",
    detail: "Excel-compatible workbook · one Ledger sheet",
  },
  {
    format: "pdf",
    label: "PDF summary",
    detail: "Totals plus line items · text-only local render",
  },
  {
    format: "json",
    label: "JSON backup",
    detail: "Full transaction dump for restore or CLI",
  },
  {
    format: "qb-csv",
    label: "QuickBooks CSV",
    detail: "Date, Description, signed Amount · income +, spend −",
    primary: true,
  },
];

/** Dense export workspace — local Blob downloads only. */
export function ExportPanel() {
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listTransactions().then((rows) => {
      if (!cancelled) setCount(rows.length);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const onExport = useCallback(async (format: ExportFormat) => {
    setBusy(format);
    setMessage(null);
    try {
      const txns = await listTransactions();
      setCount(txns.length);
      const { blob, filename } = buildExport(format, txns);
      downloadBlob(blob, filename);
      setMessage(`Downloaded ${filename} · ${txns.length} transactions`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(null);
    }
  }, []);

  return (
    <div className={styles.page}>
      <div className={styles.banner} role="note">
        Downloads stay on this device. Nothing is uploaded.
      </div>

      <div className={styles.meta}>
        <span>
          Ledger rows{" "}
          <strong className={styles.mono}>
            {count === null ? "…" : count.toLocaleString()}
          </strong>
        </span>
        <span className={styles.muted}>Generated in-browser · no network</span>
      </div>

      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Format</th>
            <th scope="col">Includes</th>
            <th scope="col" className={styles.colAction}>
              Action
            </th>
          </tr>
        </thead>
        <tbody>
          {MENU.map(({ format, label, detail, primary }) => (
            <tr key={format}>
              <td className={styles.format}>{label}</td>
              <td className={styles.detail}>{detail}</td>
              <td className={styles.colAction}>
                <button
                  type="button"
                  className={primary ? styles.btnPrimary : styles.btn}
                  disabled={busy !== null}
                  onClick={() => void onExport(format)}
                >
                  {busy === format ? "Preparing…" : "Download"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {message ? (
        <p className={styles.status} aria-live="polite">
          {message}
        </p>
      ) : null}

      <pre className={styles.cli}>
        {`# Local CLI (no network)\nstatement-desk export --format csv --in ./backup.json --out ./ledger.csv`}
      </pre>
    </div>
  );
}
