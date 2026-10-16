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
  { format: "csv", label: "CSV", detail: "Flat ledger · date, description, amount, type, category" },
  { format: "xlsx", label: "XLSX", detail: "Excel workbook · single Ledger sheet" },
  { format: "pdf", label: "PDF summary", detail: "Totals and line items · rendered on this device" },
  { format: "json", label: "JSON backup", detail: "Full dump for restore or the local CLI" },
  {
    format: "qb-csv",
    label: "QuickBooks CSV",
    detail: "Date, Description, signed amount · income +, spend −",
    primary: true,
  },
];

/** Export workspace — same card radius/shadow/type as Import. Local downloads only. */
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
      <section className={styles.main}>
        <div className={styles.banner} role="note">
          <span className={styles.bannerDot} aria-hidden />
          Downloads stay on this device. Nothing is uploaded.
        </div>

        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span>Export formats</span>
            <span className={styles.muted}>
              Ledger rows{" "}
              <strong className={styles.mono}>
                {count === null ? "…" : count.toLocaleString()}
              </strong>
            </span>
          </div>
          <div className={styles.cols} aria-hidden>
            <span>Format</span>
            <span>Includes</span>
            <span className={styles.r}>Action</span>
          </div>
          {MENU.map(({ format, label, detail, primary }) => (
            <div key={format} className={styles.row}>
              <span className={styles.format}>{label}</span>
              <span className={styles.detail}>{detail}</span>
              <span className={styles.r}>
                <button
                  type="button"
                  className={primary ? styles.primary : styles.btn}
                  disabled={busy !== null}
                  onClick={() => void onExport(format)}
                >
                  {busy === format ? "Preparing…" : "Download"}
                </button>
              </span>
            </div>
          ))}
        </div>

        {message ? (
          <p className={styles.status} aria-live="polite">
            {message}
          </p>
        ) : null}
      </section>

      <aside className={styles.side}>
        <p className={styles.h}>Privacy</p>
        <ul className={styles.facts}>
          <li>Generated in this browser</li>
          <li>No network for statement data</li>
          <li>CLI reads a JSON backup only</li>
        </ul>
        <p className={styles.h}>CLI</p>
        <pre className={styles.cli}>{`statement-desk export \\
  --format csv \\
  --in ./backup.json \\
  --out ./ledger.csv`}</pre>
      </aside>
    </div>
  );
}
