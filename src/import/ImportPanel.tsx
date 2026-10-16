import { useCallback, useRef, useState } from "react";
import { applyRules } from "../categories/rules";
import { loadCategories, loadRules } from "../categories/store";
import type { Transaction } from "../types";
import styles from "./ImportPanel.module.css";
import {
  draftsToTransactions,
  parseCsvText,
  type DraftRow,
} from "./parseCsv";

const PIPELINE = [
  "Reading file",
  "Detecting format",
  "Extracting rows",
  "Applying category rules",
  "Checking totals",
  "Ready for review",
] as const;

type Stage = "idle" | "reading" | "ready" | "error";

type Props = {
  onCommit?: (rows: Transaction[]) => void | Promise<void>;
};

function money(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

/** Import workspace: CSV → review → ledger. PDF/OCR stays local and later. */
export function ImportPanel({ onCommit }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [keepFile, setKeepFile] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [step, setStep] = useState(0);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const resetReview = () => {
    setRows([]);
    setWarnings([]);
    setError(null);
    setStage("idle");
    setStep(0);
  };

  const takeFile = (f: File | null) => {
    setFile(f);
    resetReview();
  };

  const process = useCallback(async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    setStage("reading");
    setStep(0);

    const name = file.name.toLowerCase();
    const isCsv = name.endsWith(".csv") || file.type.includes("csv") || file.type === "text/plain";

    if (!isCsv) {
      setStage("error");
      setError(
        "CSV import is live now. Drop a Statement Desk or bank CSV (Date, Description, Amount). PDF and image OCR stay on this device in a later build.",
      );
      setBusy(false);
      return;
    }

    try {
      setStep(1);
      const text = await file.text();
      setStep(2);
      const parsed = parseCsvText(text);
      if (!parsed.ok) {
        setStage("error");
        setError(parsed.error);
        setBusy(false);
        return;
      }

      setStep(3);
      const [cats, rules] = await Promise.all([loadCategories(), loadRules()]);
      const drafts = parsed.rows.map((d) => {
        const matched = applyRules(
          [
            {
              id: d.key,
              date: d.date,
              description: d.description,
              amount: d.amount,
              type: d.type,
              category: d.category,
              needsReview: d.needsReview,
              createdAt: "",
              updatedAt: "",
            },
          ],
          rules,
          cats,
        );
        if (matched[0]) {
          return {
            ...d,
            category: matched[0].category,
            confidence: "high" as const,
            needsReview: false,
          };
        }
        return d;
      });

      setStep(5);
      setRows(drafts);
      setWarnings(parsed.warnings);
      setStage("ready");
    } catch (e) {
      setStage("error");
      setError(e instanceof Error ? e.message : "Could not read that file.");
    } finally {
      setBusy(false);
    }
  }, [file, busy]);

  const toggleKeep = (key: string) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, keep: !r.keep } : r)));
  };

  const toggleAll = (keep: boolean) => {
    setRows((prev) => prev.map((r) => ({ ...r, keep })));
  };

  const commit = async () => {
    if (!onCommit || busy) return;
    const kept = draftsToTransactions(rows);
    if (kept.length === 0) return;
    setBusy(true);
    try {
      await onCommit(kept);
      setFile(null);
      resetReview();
    } finally {
      setBusy(false);
    }
  };

  const keptCount = rows.filter((r) => r.keep).length;
  const incomeSum = rows.filter((r) => r.keep && r.type === "income").reduce((s, r) => s + r.amount, 0);
  const spendSum = rows.filter((r) => r.keep && r.type === "expenditure").reduce((s, r) => s + r.amount, 0);

  return (
    <div className={styles.page}>
      <section className={styles.main}>
        <div
          className={styles.drop}
          role="button"
          tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            takeFile(e.dataTransfer.files[0] ?? null);
          }}
        >
          <div className={styles.dropIcon} aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5" />
              <path d="M8 9l4-4 4 4" />
              <path d="M4 19h16" />
            </svg>
          </div>
          <p className={styles.dropTitle}>{file ? file.name : "Drop a statement CSV here"}</p>
          <p className={styles.dropSub}>
            {file
              ? `${(file.size / 1024).toFixed(0)} KB · processed on this device only`
              : "or click to choose · CSV now (Statement Desk or Date, Description, Amount) · PDF/images later"}
          </p>
          <input
            ref={input}
            type="file"
            hidden
            accept=".csv,text/csv,.pdf,image/png,image/jpeg"
            onChange={(e) => takeFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className={styles.table}>
          <div className={styles.tableHead}>
            <span>Extracted rows</span>
            <span className={styles.muted}>
              {stage === "ready"
                ? `${keptCount} of ${rows.length} selected · review before ledger`
                : "Rows appear here for review before they reach the ledger"}
            </span>
          </div>
          <div className={styles.cols}>
            <span>Keep</span>
            <span>Date</span>
            <span>Description</span>
            <span>Type</span>
            <span className={styles.r}>Amount</span>
            <span>Confidence</span>
          </div>

          {stage === "ready" && rows.length > 0 && (
            <div className={styles.bulk}>
              <button type="button" className={styles.linkBtn} onClick={() => toggleAll(true)}>
                Keep all
              </button>
              <button type="button" className={styles.linkBtn} onClick={() => toggleAll(false)}>
                Clear all
              </button>
            </div>
          )}

          {stage === "ready" &&
            rows.map((r) => (
              <div key={r.key} className={`${styles.dataRow} ${r.keep ? "" : styles.rowOff}`}>
                <label className={styles.keepCell}>
                  <input type="checkbox" checked={r.keep} onChange={() => toggleKeep(r.key)} aria-label={`Keep ${r.description}`} />
                </label>
                <span className={styles.date}>{r.date}</span>
                <span className={styles.desc} title={r.description}>
                  {r.description}
                </span>
                <span className={r.type === "income" ? styles.typeIn : styles.typeOut}>
                  {r.type === "income" ? "Income" : "Spend"}
                </span>
                <span className={`${styles.r} ${styles.amt}`}>{money(r.amount)}</span>
                <span className={styles.conf} data-level={r.confidence}>
                  {r.confidence === "high" ? "Ready" : r.confidence === "medium" ? "Check" : "Review"}
                </span>
              </div>
            ))}

          {stage !== "ready" && (
            <div className={styles.emptyReview}>
              <p className={styles.emptyHead}>
                {stage === "error" ? "Couldn’t extract rows" : stage === "reading" ? "Reading your file…" : "No rows yet"}
              </p>
              <p className={styles.emptyText}>
                {stage === "error"
                  ? error
                  : stage === "reading"
                    ? "Parsing locally — nothing leaves this computer."
                    : "Choose a CSV, then Process statement. Nothing is added to the ledger until you confirm."}
              </p>
            </div>
          )}
        </div>

        {warnings.length > 0 && (
          <ul className={styles.warnList}>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </section>

      <aside className={styles.side}>
        <h2 className={styles.h}>Processing</h2>
        <ol className={styles.steps}>
          {PIPELINE.map((s, i) => (
            <li
              key={s}
              className={
                stage === "ready" && i <= 5
                  ? styles.stepDone
                  : stage !== "idle" && i === step
                    ? styles.stepActive
                    : stage !== "idle" && i < step
                      ? styles.stepDone
                      : ""
              }
            >
              <span className={styles.stepNum}>{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>

        {stage === "ready" && (
          <>
            <h2 className={styles.h}>Totals (kept)</h2>
            <dl className={styles.totals}>
              <div>
                <dt>Income</dt>
                <dd className={styles.amtIn}>{money(incomeSum)}</dd>
              </div>
              <div>
                <dt>Spend</dt>
                <dd className={styles.amtOut}>{money(spendSum)}</dd>
              </div>
              <div>
                <dt>Rows</dt>
                <dd className={styles.amt}>{keptCount}</dd>
              </div>
            </dl>
          </>
        )}

        <h2 className={styles.h}>Privacy</h2>
        <ul className={styles.facts}>
          <li>Parsing runs in this browser. Nothing is uploaded.</li>
          <li>
            Uncertain rows are flagged <span className={styles.pill}>Needs review</span>, never guessed.
          </li>
          <li>You choose which rows reach the ledger.</li>
        </ul>
        <label className={styles.toggle}>
          <input type="checkbox" checked={keepFile} onChange={(e) => setKeepFile(e.target.checked)} />
          Keep original statement file on this computer
        </label>
        {stage === "ready" ? (
          <button type="button" className={styles.primary} disabled={keptCount === 0 || busy || !onCommit} onClick={commit}>
            Add {keptCount} to ledger
          </button>
        ) : (
          <button type="button" className={styles.primary} disabled={!file || busy} onClick={process}>
            {busy ? "Working…" : "Process statement"}
          </button>
        )}
        {keepFile && (
          <p className={styles.keepNote}>File retention lands with statement storage in a follow-up.</p>
        )}
      </aside>
    </div>
  );
}
