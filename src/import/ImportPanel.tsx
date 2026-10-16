import { useRef, useState } from "react";
import styles from "./ImportPanel.module.css";

const PIPELINE = ["Reading file", "Detecting pages", "Extracting text", "Finding transactions", "Checking totals", "Ready for review"] as const;

/** Full-width import workspace. Extraction runs locally in a later milestone. */
export function ImportPanel() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [keep, setKeep] = useState(false);

  return (
    <div className={styles.page}>
      <section className={styles.main}>
        <div className={styles.drop} role="button" tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); setFile(e.dataTransfer.files[0] ?? null); }}>
          <div className={styles.dropIcon} aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5" /><path d="M8 9l4-4 4 4" /><path d="M4 19h16" />
            </svg>
          </div>
          <p className={styles.dropTitle}>{file ? file.name : "Drop a bank statement here"}</p>
          <p className={styles.dropSub}>
            {file ? `${(file.size / 1024).toFixed(0)} KB · ready to process on this device` : "or click to choose a file · PDF, JPG, PNG, scanned pages up to 50 MB"}
          </p>
          <input ref={input} type="file" hidden accept=".pdf,image/png,image/jpeg"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>

        <div className={styles.table}>
          <div className={styles.tableHead}>
            <span>Extracted rows</span>
            <span className={styles.muted}>Rows appear here for review before they reach the ledger</span>
          </div>
          <div className={styles.cols}><span>Keep</span><span>Date</span><span>Description</span><span>Type</span><span className={styles.r}>Amount</span><span>Confidence</span></div>
          {Array.from({ length: 12 }, (_, i) => i).map((i) => (
            <div key={i} className={styles.ghostRow} aria-hidden>
              {[18, 64, 220, 70, 60, 54].map((w, j) => <span key={j} className={styles.ghost} style={{ width: w }} />)}
            </div>
          ))}
        </div>
      </section>

      <aside className={styles.side}>
        <h2 className={styles.h}>Processing</h2>
        <ol className={styles.steps}>
          {PIPELINE.map((s, i) => (
            <li key={s} className={file && i === 0 ? styles.stepActive : ""}>
              <span className={styles.stepNum}>{i + 1}</span>{s}
            </li>
          ))}
        </ol>
        <h2 className={styles.h}>Privacy</h2>
        <ul className={styles.facts}>
          <li>Text recognition runs in this browser. Nothing is uploaded.</li>
          <li>Uncertain rows are flagged <span className={styles.pill}>Needs review</span>, never guessed.</li>
          <li>Duplicates and unbalanced totals are warned before import.</li>
        </ul>
        <label className={styles.toggle}>
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          Keep original statement file on this computer
        </label>
        <button type="button" className={styles.primary} disabled={!file}>Process statement</button>
      </aside>
    </div>
  );
}
