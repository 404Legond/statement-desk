import { useCallback, useRef, useState } from "react";
import {
  putStatement,
  updateStatementRetained,
  type StoredStatement,
} from "../storage/db";
import styles from "./ImportPanel.module.css";
import {
  candidatesFromText,
  extractPdfText,
  type TextCandidate,
} from "./extractPdfText";

const PIPELINE = [
  "Reading file",
  "Detecting pages",
  "Extracting text",
  "Finding transactions",
  "Checking totals",
  "Ready for review",
] as const;

const ACCEPT =
  ".pdf,image/png,image/jpeg,image/jpg,application/pdf";

type ProcessState = "idle" | "saving" | "ocr-pending" | "error";

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function mimeLabel(file: File): string {
  const t = (file.type || "").toLowerCase();
  const name = file.name.toLowerCase();
  if (t.includes("pdf") || name.endsWith(".pdf")) return "PDF";
  if (t.includes("png") || name.endsWith(".png")) return "PNG";
  if (t.includes("jpeg") || t.includes("jpg") || name.endsWith(".jpg") || name.endsWith(".jpeg"))
    return "JPG";
  return file.type || "File";
}

function isAllowed(file: File): boolean {
  const name = file.name.toLowerCase();
  const t = (file.type || "").toLowerCase();
  return (
    t.includes("pdf") ||
    name.endsWith(".pdf") ||
    t.includes("png") ||
    name.endsWith(".png") ||
    t.includes("jpeg") ||
    t.includes("jpg") ||
    name.endsWith(".jpg") ||
    name.endsWith(".jpeg")
  );
}

/** Full-width import workspace. Files stay local; OCR arrives in a later build. */
export function ImportPanel() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [statementId, setStatementId] = useState<string | null>(null);
  const [keep, setKeep] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [processState, setProcessState] = useState<ProcessState>("idle");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(-1);
  const [candidates, setCandidates] = useState<TextCandidate[]>([]);
  const [extractMeta, setExtractMeta] = useState<string | null>(null);

  const resetProcess = () => {
    setProcessState("idle");
    setStatusMsg(null);
    setActiveStep(-1);
    setCandidates([]);
    setExtractMeta(null);
  };

  const takeFile = useCallback(
    async (next: File | null) => {
      if (!next) {
        setFile(null);
        setStatementId(null);
        resetProcess();
        return;
      }
      if (!isAllowed(next)) {
        setFile(null);
        setStatementId(null);
        setProcessState("error");
        setStatusMsg("Choose a PDF, JPG, or PNG statement (up to 50 MB).");
        return;
      }
      if (next.size > 50 * 1024 * 1024) {
        setFile(null);
        setStatementId(null);
        setProcessState("error");
        setStatusMsg("That file is over 50 MB. Pick a smaller statement.");
        return;
      }

      setBusy(true);
      setProcessState("saving");
      setStatusMsg(null);
      setActiveStep(0);
      try {
        const id = crypto.randomUUID();
        const record: StoredStatement = {
          id,
          name: next.name,
          mimeType: next.type || "application/octet-stream",
          size: next.size,
          retained: keep,
          blob: next,
          createdAt: new Date().toISOString(),
        };
        await putStatement(record);
        setFile(next);
        setStatementId(id);
        setProcessState("idle");
        setActiveStep(0);
      } catch (e) {
        setFile(null);
        setStatementId(null);
        setProcessState("error");
        setStatusMsg(
          e instanceof Error ? e.message : "Could not store that file on this device.",
        );
        setActiveStep(-1);
      } finally {
        setBusy(false);
      }
    },
    [keep],
  );

  const onKeepChange = async (checked: boolean) => {
    setKeep(checked);
    if (statementId) {
      try {
        await updateStatementRetained(statementId, checked);
        // If turning keep back on, re-attach the in-memory File blob.
        if (checked && file) {
          await putStatement({
            id: statementId,
            name: file.name,
            mimeType: file.type || "application/octet-stream",
            size: file.size,
            retained: true,
            blob: file,
            createdAt: new Date().toISOString(),
          });
        }
      } catch {
        /* ignore — toggle still reflects intent in UI */
      }
    }
  };

  const process = async () => {
    if (!file || busy) return;
    setBusy(true);
    setProcessState("saving");
    setStatusMsg(null);
    setActiveStep(0);
    setCandidates([]);
    setExtractMeta(null);
    try {
      const isPdf =
        file.type.toLowerCase().includes("pdf") || file.name.toLowerCase().endsWith(".pdf");
      setActiveStep(1);
      if (!isPdf) {
        setActiveStep(2);
        setProcessState("ocr-pending");
        setStatusMsg(
          "Image OCR isn’t hooked up yet. PDF text extract works locally — drop a text PDF, or keep this file for later.",
        );
        return;
      }
      const data = await file.arrayBuffer();
      setActiveStep(2);
      const extracted = await extractPdfText(data);
      setActiveStep(3);
      const found = candidatesFromText(extracted.fullText);
      setCandidates(found);
      setExtractMeta(
        `${extracted.pageCount} page${extracted.pageCount === 1 ? "" : "s"} · ${extracted.fullText.length.toLocaleString()} characters of text`,
      );
      setActiveStep(found.length ? 5 : 3);
      if (found.length) {
        setProcessState("idle");
        setStatusMsg(
          `Found ${found.length} possible row${found.length === 1 ? "" : "s"} from text (review carefully — confidence is heuristic only).`,
        );
      } else {
        setProcessState("ocr-pending");
        setStatusMsg(
          "PDF text was read on this device, but no date+amount lines were detected. Nothing was invented. Transaction parsing comes next.",
        );
      }
    } catch (e) {
      setProcessState("error");
      setStatusMsg(e instanceof Error ? e.message : "Could not process that file.");
    } finally {
      setBusy(false);
    }
  };

  const dropMeta = file
    ? `${formatBytes(file.size)} · ${mimeLabel(file)} · stored on this device`
    : "or click to choose · PDF, JPG, PNG · scanned pages up to 50 MB";

  return (
    <div className={styles.page}>
      <section className={styles.main}>
        <div
          className={`${styles.drop} ${dragOver ? styles.dropActive : ""} ${file ? styles.dropFilled : ""}`}
          role="button"
          tabIndex={0}
          aria-label={file ? `Selected ${file.name}. Click to choose another.` : "Drop a bank statement here"}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              input.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void takeFile(e.dataTransfer.files[0] ?? null);
          }}
        >
          {file ? (
            <div className={styles.fileCard}>
              <span className={styles.fileBadge} aria-hidden>{mimeLabel(file)}</span>
              <div className={styles.fileInfo}>
                <p className={styles.dropTitle} title={file.name}>{file.name}</p>
                <p className={styles.dropSub}>
                  {formatBytes(file.size)} · {keep ? "Stored on this device" : "Held in memory only"}
                </p>
              </div>
              <span className={styles.fileReady}>
                {processState === "ocr-pending" ? "Awaiting extraction" : "Ready to process"}
              </span>
              <button
                type="button"
                className={styles.fileAction}
                onClick={(e) => {
                  e.stopPropagation();
                  input.current?.click();
                }}
              >
                Replace
              </button>
              <button
                type="button"
                className={styles.fileRemove}
                aria-label={`Remove ${file.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void takeFile(null);
                  if (input.current) input.current.value = "";
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
          ) : (
            <>
              <div className={styles.dropIcon} aria-hidden>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 16V5" />
                  <path d="M8 9l4-4 4 4" />
                  <path d="M4 19h16" />
                </svg>
              </div>
              <p className={styles.dropTitle}>Drop a bank statement here</p>
              <p className={styles.dropSub}>{dropMeta}</p>
            </>
          )}
          <input
            ref={input}
            type="file"
            hidden
            accept={ACCEPT}
            onChange={(e) => {
              void takeFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
        </div>

        {statusMsg && (
          <div
            className={`${styles.status} ${processState === "error" ? styles.statusError : styles.statusInfo}`}
            role="status"
          >
            <strong>
              {processState === "error"
                ? "Something went wrong"
                : processState === "ocr-pending"
                  ? extractMeta
                    ? "Text read — no rows yet"
                    : "Not ready yet"
                  : "Status"}
            </strong>
            <span>{statusMsg}</span>
            {extractMeta && (
              <span className={styles.statusHint}>{extractMeta} · pdf.js · this device only</span>
            )}
          </div>
        )}

        <div className={styles.table}>
          <div className={styles.tableHead}>
            <span>Extracted rows</span>
            <span className={styles.muted}>Rows appear here for review before they reach the ledger</span>
          </div>
          <div className={styles.cols}>
            <span>Keep</span>
            <span>Date</span>
            <span>Description</span>
            <span>Type</span>
            <span className={styles.r}>Amount</span>
            <span>Confidence</span>
          </div>
          {candidates.length > 0 ? (
            candidates.map((r) => (
              <div key={r.key} className={styles.dataRow}>
                <label className={styles.keepCell}>
                  <input
                    type="checkbox"
                    checked={r.keep}
                    onChange={() =>
                      setCandidates((prev) =>
                        prev.map((x) => (x.key === r.key ? { ...x, keep: !x.keep } : x)),
                      )
                    }
                    aria-label={`Keep ${r.description}`}
                  />
                </label>
                <span className={styles.dateCell}>{r.date}</span>
                <span className={styles.descCell} title={r.description}>{r.description}</span>
                <span>{r.type === "income" ? "Income" : "Spend"}</span>
                <span className={styles.r}>{r.amount.toFixed(2)}</span>
                <span>{r.confidence === "medium" ? "Check" : "Review"}</span>
              </div>
            ))
          ) : (
            <div className={styles.emptyExtract} role="status">
              <p className={styles.emptyExtractTitle}>No rows extracted yet</p>
              <p className={styles.emptyExtractText}>
                {file
                  ? processState === "ocr-pending"
                    ? extractMeta
                      ? `Read ${extractMeta} locally — no date+amount lines matched. Nothing was invented.`
                      : "Image OCR isn’t ready yet. PDF text extract runs on this device when you Process a PDF."
                    : "Process the statement when you’re ready. PDF text is extracted locally for review."
                  : "Choose a statement file to get started. Nothing is uploaded."}
              </p>
            </div>
          )}
        </div>
      </section>

      <aside className={styles.side}>
        <h2 className={styles.h}>Processing</h2>
        <ol className={styles.steps}>
          {PIPELINE.map((s, i) => {
            const done = activeStep > i || (candidates.length > 0 && i <= 5);
            const active = activeStep === i && !candidates.length;
            const blocked = processState === "ocr-pending" && !extractMeta && i >= 2;
            return (
              <li
                key={s}
                className={[
                  done ? styles.stepDone : "",
                  active ? styles.stepActive : "",
                  blocked ? styles.stepBlocked : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className={styles.stepNum}>{done ? "✓" : i + 1}</span>
                {s}
              </li>
            );
          })}
        </ol>
        <h2 className={styles.h}>Privacy</h2>
        <ul className={styles.facts}>
          <li>Files stay in this browser’s storage. Nothing is uploaded.</li>
          <li>
            Uncertain rows will be flagged <span className={styles.pill}>Needs review</span>, never guessed.
          </li>
          <li>Duplicates and unbalanced totals will be warned before import.</li>
        </ul>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => void onKeepChange(e.target.checked)}
          />
          Keep original statement file on this computer
        </label>
        <button
          type="button"
          className={styles.primary}
          disabled={!file || busy}
          onClick={() => void process()}
        >
          {busy ? "Working…" : "Process statement"}
        </button>
      </aside>
    </div>
  );
}
