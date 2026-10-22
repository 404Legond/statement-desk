import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  listTransactions,
  putStatement,
  deleteStatement,
  updateStatementRetained,
  upsertTransactions,
  type StoredStatement,
} from "../storage/db";
import { clearImportDraft, loadImportDraft, saveImportDraft } from "../storage/importDraft";
import type { Transaction } from "../types";
import { isValidDate, parseAmount } from "../spreadsheet/engine";
import { SendByPhoneModal } from "../phone/SendByPhoneModal";
import styles from "./ImportPanel.module.css";
import {
  brainCategoryLabel,
  nextBrainCategory,
  suggestCategory,
} from "./classifyType";
import {
  candidatesFromText,
  extractPdfText,
  markDuplicates,
  type TextCandidate,
} from "./extractPdfText";

const GUIDE = ["Select", "Extract", "Review", "Confirm"] as const;

const PIPELINE = [
  "Reading file",
  "Detecting pages",
  "Extracting text",
  "Finding transactions",
  "Checking totals",
  "Ready for review",
] as const;

const ACCEPT = ".pdf,image/png,image/jpeg,image/jpg,application/pdf";

type ProcessState = "idle" | "saving" | "extracting" | "ocr-pending" | "error" | "confirmed";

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

function isPdfFile(file: File): boolean {
  return file.type.toLowerCase().includes("pdf") || file.name.toLowerCase().endsWith(".pdf");
}

/** Full-width import workspace. Files stay local; nothing leaves the device. */
export function ImportPanel({ onConfirmed }: { onConfirmed?: () => void } = {}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [draftName, setDraftName] = useState<string | null>(null);
  const [statementId, setStatementId] = useState<string | null>(null);
  const [keep, setKeep] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [processState, setProcessState] = useState<ProcessState>("idle");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(-1);
  const [candidates, setCandidates] = useState<TextCandidate[]>([]);
  /** Ledger rows at extract time; edits re-check duplicates against them. */
  const existingRef = useRef<Awaited<ReturnType<typeof listTransactions>>>([]);
  /** Apply an edit to one row and re-run its duplicate check, so an edit can't hide (or create) a dup. */
  const editRow = (key: string, patch: (x: TextCandidate) => TextCandidate) =>
    setCandidates((prev) =>
      prev.map((x) => {
        if (x.key !== key) return x;
        const next = patch(x);
        const [re] = markDuplicates([next], existingRef.current);
        return re.duplicate || !x.duplicate ? re : { ...re, confidence: next.confidence === "low" ? "medium" : next.confidence };
      }),
    );
  const [extractMeta, setExtractMeta] = useState<string | null>(null);
  const [confirmedCount, setConfirmedCount] = useState(0);
  const [reviewFilter, setReviewFilter] = useState<"all" | "kept" | "duplicates">("all");
  const [pendingConfirm, setPendingConfirm] = useState(false);
  const [sendPhoneOpen, setSendPhoneOpen] = useState(false);

  // Resume an unfinished Import review after refresh.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const draft = await loadImportDraft();
      if (!draft || cancelled) return;
      existingRef.current = await listTransactions();
      const marked = markDuplicates(draft.candidates, existingRef.current);
      setCandidates(marked);
      setStatementId(draft.statementId);
      setDraftName(draft.fileName);
      setExtractMeta(draft.extractMeta);
      setProcessState("ocr-pending");
      setStatusMsg(
        `Restored ${marked.length} review row${marked.length === 1 ? "" : "s"} from your last session — confirm when ready.`,
      );
      setActiveStep(2);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Autosave review rows whenever they change (ledger confirm clears the draft).
  useEffect(() => {
    if (processState === "confirmed") return;
    if (!candidates.length) return;
    const name = file?.name || draftName || "statement";
    const t = window.setTimeout(() => {
      void saveImportDraft({
        fileName: name,
        statementId,
        candidates,
        extractMeta,
      });
    }, 400);
    return () => window.clearTimeout(t);
  }, [candidates, statementId, extractMeta, file, draftName, processState]);

  const keptCount = useMemo(() => candidates.filter((c) => c.keep).length, [candidates]);
  const dupCount = useMemo(() => candidates.filter((c) => c.duplicate).length, [candidates]);
  const keptTotals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const c of candidates) {
      if (!c.keep) continue;
      const cents = Math.round(c.amount * 100);
      if (c.type === "income") inc += cents;
      else exp += cents;
    }
    return { inc, exp };
  }, [candidates]);
  const blankKept = useMemo(
    () => candidates.filter((c) => c.keep && !c.description.trim()).length,
    [candidates],
  );
  const setAllKeep = (mode: "all" | "none" | "nondup") =>
    setCandidates((prev) =>
      prev.map((x) => ({ ...x, keep: mode === "all" ? true : mode === "none" ? false : !x.duplicate })),
    );
  const visible = useMemo(() => {
    if (reviewFilter === "kept") return candidates.filter((c) => c.keep);
    if (reviewFilter === "duplicates") return candidates.filter((c) => c.duplicate);
    return candidates;
  }, [candidates, reviewFilter]);

  const guideIndex = useMemo(() => {
    if (processState === "confirmed") return 3;
    if (candidates.length > 0 || (extractMeta && processState === "ocr-pending")) return 2;
    if (processState === "extracting" || processState === "saving") return 1;
    if (file) return 1;
    return 0;
  }, [file, processState, candidates.length, extractMeta]);

  const resetProcess = () => {
    setProcessState("idle");
    setStatusMsg(null);
    setActiveStep(-1);
    setCandidates([]);
    setExtractMeta(null);
    setConfirmedCount(0);
    setReviewFilter("all");
    setPendingConfirm(false);
    setDraftName(null);
    void clearImportDraft();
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
      setCandidates([]);
      setExtractMeta(null);
      setConfirmedCount(0);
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
        setStatusMsg(
          "File ready. Click Process statement to extract lines.",
        );
      } catch (e) {
        setFile(null);
        setStatementId(null);
        setProcessState("error");
        setStatusMsg(
          e instanceof Error ? e.message : "Could not open that file.",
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
        /* toggle still reflects intent */
      }
    }
  };

  const process = async () => {
    if (!file || busy) return;
    setBusy(true);
    setProcessState("extracting");
    setStatusMsg(null);
    setActiveStep(0);
    setCandidates([]);
    setExtractMeta(null);
    setConfirmedCount(0);
    try {
      setActiveStep(1);
      if (!isPdfFile(file)) {
        setActiveStep(2);
        setProcessState("ocr-pending");
        setStatusMsg(
          "Image OCR isn’t ready yet. Drop a text PDF for best results, or keep this file for later.",
        );
        return;
      }
      const data = await file.arrayBuffer();
      setActiveStep(2);
      const extracted = await extractPdfText(data);
      setActiveStep(3);
      const found = candidatesFromText(extracted.fullText);
      const existing = await listTransactions();
      existingRef.current = existing;
      const marked = markDuplicates(found, existing);
      const dupCount = marked.filter((r) => r.duplicate).length;
      setCandidates(marked);
      setExtractMeta(
        `${extracted.pageCount} page${extracted.pageCount === 1 ? "" : "s"} · ${extracted.fullText.length.toLocaleString()} characters of text`,
      );
      setActiveStep(marked.length ? 5 : 3);
      if (marked.length) {
        setProcessState("idle");
        setStatusMsg(
          dupCount
            ? `Preview ${marked.length} row${marked.length === 1 ? "" : "s"} — ${dupCount} possible duplicate${dupCount === 1 ? "" : "s"} left unchecked (same date, amount, type, description as the ledger). Confirm only what you keep.`
            : `Preview ${marked.length} possible row${marked.length === 1 ? "" : "s"} from local text. Uncheck anything wrong, then Confirm to ledger — nothing was invented beyond date+amount lines.`,
        );
      } else {
        setProcessState("ocr-pending");
        setStatusMsg(
          "PDF text was read, but no date+amount lines were detected.",
        );
      }
    } catch (e) {
      setProcessState("error");
      setStatusMsg(e instanceof Error ? e.message : "Could not process that file.");
    } finally {
      setBusy(false);
    }
  };

  const confirmToLedger = async () => {
    const kept = candidates.filter((c) => c.keep);
    if (!kept.length || busy) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const rows: Transaction[] = kept.map((c) => {
        const category = (c.category || "").trim();
        return {
          id: crypto.randomUUID(),
          date: c.date,
          description: c.description,
          amount: c.amount,
          type: c.type,
          category,
          needsReview: !category,
          sourceStatementId: statementId ?? undefined,
          createdAt: now,
          updatedAt: now,
        };
      });
      await upsertTransactions(rows);
      await clearImportDraft();
      if (!keep && statementId) {
        // Privacy: drop the original file once rows are saved unless the user chose to keep it.
        await deleteStatement(statementId).catch(() => {});
      }
      setConfirmedCount(rows.length);
      setProcessState("confirmed");
      const auto = rows.filter((r) => r.category).length;
      setStatusMsg(
        auto
          ? `Saved ${rows.length} row${rows.length === 1 ? "" : "s"} to your ledger — ${auto} auto-categorized. Opening Ledger…`
          : `Saved ${rows.length} row${rows.length === 1 ? "" : "s"} to your ledger. Opening Ledger…`,
      );
      onConfirmed?.();
    } catch (e) {
      setProcessState("error");
      setStatusMsg(e instanceof Error ? e.message : "Could not save rows to the ledger.");
    } finally {
      setBusy(false);
    }
  };

  const dropMeta = file
    ? `${formatBytes(file.size)} · ${mimeLabel(file)}`
    : "or click to choose · PDF, JPG, PNG · up to 50 MB";

  // Esc closes confirm; with a file and no rows yet, Enter runs Process.
  const onPageKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape" && pendingConfirm && !busy) {
      e.preventDefault();
      setPendingConfirm(false);
      return;
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && file && !busy && processState !== "confirmed") {
      e.preventDefault();
      if (candidates.length && keptCount && !blankKept) setPendingConfirm(true);
      else void process();
    }
  };

  return (
    <div className={styles.page} onKeyDown={onPageKey}>
      <section className={styles.main}>
        <nav className={styles.guide} aria-label="Import steps">
          {GUIDE.map((label, i) => (
            <span
              key={label}
              className={[
                styles.guideStep,
                i === guideIndex ? styles.guideActive : "",
                i < guideIndex ? styles.guideDone : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span className={styles.guideNum}>{i < guideIndex ? "✓" : i + 1}</span>
              {label}
            </span>
          ))}
        </nav>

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
              <span className={styles.fileBadge} aria-hidden>
                {mimeLabel(file)}
              </span>
              <div className={styles.fileInfo}>
                <p className={styles.dropTitle} title={file.name}>
                  {file.name}
                </p>
                <p className={styles.dropSub}>
                  {formatBytes(file.size)} · {keep ? "Original kept" : "Original discarded after confirm"}
                </p>
              </div>
              <span className={styles.fileReady}>
                {processState === "confirmed"
                  ? "In ledger"
                  : processState === "ocr-pending"
                    ? "Awaiting better extract"
                    : processState === "extracting"
                      ? "Extracting…"
                      : candidates.length
                        ? "Ready to confirm"
                        : "Ready to process"}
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
            <div className={styles.dropEmpty}>
              <div className={styles.dropIcon} aria-hidden>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 16V5" />
                  <path d="M8 9l4-4 4 4" />
                  <path d="M4 19h16" />
                </svg>
              </div>
              <div className={styles.dropCopy}>
                <p className={styles.dropTitle}>Drop a bank statement here</p>
                <p className={styles.dropSub}>{dropMeta}</p>
                <div className={styles.formatPills} aria-hidden>
                  <span>PDF</span>
                  <span>JPG</span>
                  <span>PNG</span>
                </div>
              </div>
              <div className={styles.dropActions} onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className={styles.dropBrowse}
                  onClick={() => input.current?.click()}
                >
                  Choose file
                </button>
                <button
                  type="button"
                  className={styles.dropPhone}
                  onClick={() => setSendPhoneOpen(true)}
                >
                  From another device
                </button>
              </div>
            </div>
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

        {sendPhoneOpen ? (
          <SendByPhoneModal
            onClose={() => setSendPhoneOpen(false)}
            onFile={(f) => {
              setSendPhoneOpen(false);
              void takeFile(f);
            }}
          />
        ) : null}

        {statusMsg && (
          <div
            className={`${styles.status} ${
              processState === "error"
                ? styles.statusError
                : processState === "confirmed"
                  ? styles.statusOk
                  : styles.statusInfo
            }`}
            role="status"
          >
            <strong>
              {processState === "error"
                ? "Something went wrong"
                : processState === "confirmed"
                  ? "Confirmed to ledger"
                  : processState === "ocr-pending"
                    ? extractMeta
                      ? "Text read — no rows yet"
                      : "Not ready yet"
                    : processState === "extracting"
                      ? "Extracting"
                      : "Status"}
            </strong>
            <span>{statusMsg}</span>
            {extractMeta && (
              <span className={styles.statusHint}>{extractMeta}</span>
            )}
          </div>
        )}

        <div className={candidates.length > 0 ? styles.table : `${styles.table} ${styles.tableEmpty}`}>
          {candidates.length > 0 || confirmedCount > 0 ? (
          <div className={styles.tableHead}>
            <span>
              Review rows
              {candidates.length > 0 ? ` · ${keptCount} of ${candidates.length} kept` : ""}
              {confirmedCount > 0 ? ` · ${confirmedCount} confirmed` : ""}
            </span>
            <span className={styles.muted}>Correct before confirm — never invents missing lines</span>
          </div>
          ) : null}
          {candidates.length > 0 ? (
            <div className={styles.summaryBar}>
              <div className={styles.summaryStats} aria-live="polite">
                <span>
                  <strong className={styles.mono}>{candidates.length}</strong> found
                </span>
                <span>
                  <strong className={styles.mono}>{keptCount}</strong> kept
                </span>
                <span>
                  <strong className={styles.mono}>{dupCount}</strong> duplicates
                </span>
              </div>
              <span className={styles.totals} aria-live="polite">
                In <b className="sd-num">{(keptTotals.inc / 100).toFixed(2)}</b> · Out{" "}
                <b className="sd-num">{(keptTotals.exp / 100).toFixed(2)}</b>
              </span>
              {blankKept > 0 && (
                <span className={`${styles.chip} ${styles.chipErr}`} role="alert">
                  {blankKept} kept row{blankKept === 1 ? "" : "s"} missing a description
                </span>
              )}
              <div className={styles.filterBar} role="group" aria-label="Bulk keep">
                <button type="button" className={styles.filterBtn} disabled={processState === "confirmed"} onClick={() => setAllKeep("nondup")}>
                  Keep non-duplicates
                </button>
                <button type="button" className={styles.filterBtn} disabled={processState === "confirmed"} onClick={() => setAllKeep("all")}>
                  Keep all
                </button>
                <button type="button" className={styles.filterBtn} disabled={processState === "confirmed"} onClick={() => setAllKeep("none")}>
                  Clear
                </button>
              </div>
              <div className={styles.filterBar} role="group" aria-label="Filter review rows">
                {(
                  [
                    ["all", "All"],
                    ["kept", "Kept"],
                    ["duplicates", "Duplicates"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={reviewFilter === id ? styles.filterActive : styles.filterBtn}
                    aria-pressed={reviewFilter === id}
                    onClick={() => setReviewFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {candidates.length > 0 ? (
            <div className={styles.cols}>
              <span>Keep</span>
              <span>Date</span>
              <span>Description</span>
              <span>Type</span>
              <span>Category</span>
              <span className={styles.r}>Amount</span>
              <span>Flag</span>
            </div>
          ) : null}
          {candidates.length > 0 ? (
            <div className={styles.tableBody} role="list" aria-label="Extracted statement rows">
              {visible.map((r) => (
                <div key={r.key} className={styles.dataRow} data-dup={r.duplicate ? "true" : undefined} role="listitem">
                  <label className={styles.keepCell}>
                    <input
                      type="checkbox"
                      checked={r.keep}
                      disabled={processState === "confirmed"}
                      onChange={() =>
                        setCandidates((prev) =>
                          prev.map((x) => (x.key === r.key ? { ...x, keep: !x.keep } : x)),
                        )
                      }
                      aria-label={`Keep ${r.description}`}
                    />
                  </label>
                  <input
                    key={`${r.key}-d-${r.date}`}
                    className={`${styles.descInput} ${styles.dateCell}`}
                    defaultValue={r.date}
                    disabled={processState === "confirmed"}
                    aria-label={`Date for ${r.description}`}
                    title="YYYY-MM-DD"
                    onChange={(e) => {
                      e.currentTarget.setAttribute("aria-invalid", isValidDate(e.currentTarget.value.trim()) ? "false" : "true");
                    }}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (!isValidDate(v)) { e.currentTarget.value = r.date; e.currentTarget.setAttribute("aria-invalid", "false"); return; }
                      editRow(r.key, (x) => ({ ...x, date: v }));
                    }}
                  />
                  <input
                    className={styles.descInput}
                    value={r.description}
                    disabled={processState === "confirmed"}
                    aria-label={`Description for ${r.date}`}
                    aria-invalid={r.keep && !r.description.trim() ? true : undefined}
                    onChange={(e) => {
                      const v = e.target.value;
                      editRow(r.key, (x) => ({
                        ...x,
                        description: v,
                        category: suggestCategory(v, x.type),
                      }));
                    }}
                  />
                  <button
                    type="button"
                    className={styles.typeBtn}
                    disabled={processState === "confirmed"}
                    onClick={() =>
                      editRow(r.key, (x) => {
                        const type = x.type === "income" ? "expenditure" : "income";
                        return { ...x, type, category: suggestCategory(x.description, type) };
                      })
                    }
                  >
                    {r.type === "income" ? "Income" : "Spend"}
                  </button>
                  <button
                    type="button"
                    className={styles.typeBtn}
                    disabled={processState === "confirmed"}
                    title="Click to cycle category"
                    onClick={() =>
                      editRow(r.key, (x) => ({
                        ...x,
                        category: nextBrainCategory(x.category || "", x.type),
                      }))
                    }
                  >
                    {brainCategoryLabel(r.category || "")}
                  </button>
                  <input
                    key={`${r.key}-${r.amount}`}
                    className={`${styles.descInput} ${styles.r}`}
                    defaultValue={r.amount.toFixed(2)}
                    inputMode="decimal"
                    disabled={processState === "confirmed"}
                    aria-label={`Amount for ${r.description}`}
                    onChange={(e) => {
                      e.currentTarget.setAttribute("aria-invalid", parseAmount(e.currentTarget.value) === null ? "true" : "false");
                    }}
                    onBlur={(e) => {
                      const v = parseAmount(e.currentTarget.value);
                      if (v === null) { e.currentTarget.value = r.amount.toFixed(2); e.currentTarget.setAttribute("aria-invalid", "false"); return; }
                      editRow(r.key, (x) => ({ ...x, amount: v }));
                    }}
                  />
                  <span className={r.duplicate ? styles.flagDup : styles.flag}>
                    {r.duplicate ? "Duplicate" : r.category ? "Auto" : r.confidence === "medium" ? "Check" : "Review"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.emptyExtract} role="status">
              {!file ? (
                <>
                  <div className={styles.emptyHead}>
                    <div>
                      <p className={styles.emptyExtractTitle}>How import works</p>
                      <p className={styles.emptyExtractText}>
                        Select → Extract → Review → Confirm. Kept rows land in the ledger as Needs review.
                      </p>
                    </div>
                    <ul className={styles.needList} aria-label="What you need">
                      <li>Text PDF preferred</li>
                      <li>Up to 50 MB</li>
                      <li>JPG / PNG ok</li>
                    </ul>
                  </div>
                  <div className={styles.howGrid}>
                    <div className={styles.howCard}>
                      <span className={styles.howNum}>1</span>
                      <strong>Select</strong>
                      <p>Drop or choose a PDF, JPG, or PNG statement.</p>
                    </div>
                    <div className={styles.howCard}>
                      <span className={styles.howNum}>2</span>
                      <strong>Extract</strong>
                      <p>Pull date, description, and amount lines from the file.</p>
                    </div>
                    <div className={styles.howCard}>
                      <span className={styles.howNum}>3</span>
                      <strong>Review</strong>
                      <p>Edit dates, amounts, and types. Duplicates stay unchecked.</p>
                    </div>
                    <div className={styles.howCard}>
                      <span className={styles.howNum}>4</span>
                      <strong>Confirm</strong>
                      <p>Only kept rows reach the ledger as Needs review.</p>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className={styles.emptyExtractTitle}>No rows to review yet</p>
                  <p className={styles.emptyExtractText}>
                    {processState === "ocr-pending"
                      ? extractMeta
                        ? `Read ${extractMeta} — no date+amount lines matched.`
                        : "Image OCR isn’t ready yet. Process a text PDF for best results."
                      : processState === "extracting"
                        ? "Extracting lines…"
                        : "Process the statement when you’re ready, then review before confirming."}
                  </p>
                  <ul className={styles.emptyChecklist}>
                    <li>Process a text PDF for best results</li>
                    <li>Review every row — duplicates stay unchecked</li>
                    <li>Confirm only what should reach the ledger</li>
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      <aside className={styles.side}>
        <h2 className={styles.h}>Pipeline</h2>
        <ol className={styles.steps}>
          {PIPELINE.map((s, i) => {
            const done = activeStep > i || (candidates.length > 0 && i <= 5) || processState === "confirmed";
            const active = activeStep === i && !candidates.length && processState !== "confirmed";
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

        <h2 className={styles.h}>Tips</h2>
        <ul className={styles.facts}>
          <li>Text PDFs extract more cleanly than scans</li>
          <li>Duplicates stay unchecked by default</li>
          <li>
            Confirmed rows land as <span className={styles.pill}>Needs review</span>
          </li>
        </ul>

        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => void onKeepChange(e.target.checked)}
          />
          Keep original statement file
        </label>

        <button
          type="button"
          className={styles.primary}
          disabled={!file || busy || processState === "confirmed"}
          onClick={() => void process()}
        >
          {busy && processState === "extracting"
            ? "Extracting…"
            : busy
              ? "Working…"
              : candidates.length
                ? "Re-process statement"
                : "Process statement"}
        </button>

        <button
          type="button"
          className={styles.secondary}
          disabled={!keptCount || busy || blankKept > 0 || processState === "confirmed"}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          onClick={() => setPendingConfirm(true)}
        >
          {processState === "confirmed"
            ? `Confirmed ${confirmedCount} to ledger`
            : `Confirm ${keptCount || ""} to ledger`.replace(/\s+/g, " ").trim()}
        </button>
        <p className={styles.kbd}>
          <kbd>⌘</kbd>/<kbd>Ctrl</kbd>+<kbd>Enter</kbd> · <kbd>Esc</kbd>
        </p>
      </aside>

      {pendingConfirm ? (
        <div
          className={styles.confirmBackdrop}
          role="presentation"
          onClick={() => !busy && setPendingConfirm(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !busy) setPendingConfirm(false);
          }}
        >
          <div
            className={styles.confirm}
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="import-confirm-title" className={styles.confirmTitle}>
              Confirm to ledger
            </h2>
            <p className={styles.confirmBody}>
              Add <strong className={styles.mono}>{keptCount}</strong> kept row
              {keptCount === 1 ? "" : "s"} to the ledger
              {dupCount ? (
                <>
                  {" "}
                  (<strong className={styles.mono}>{dupCount}</strong> duplicate
                  {dupCount === 1 ? "" : "s"} stay unchecked)
                </>
              ) : null}
              . Auto-fills Supplies, Vehicle, Advertising, Insurance, Phone/Net, Other for tax.
            </p>
            <div className={styles.confirmActions}>
              <button
                type="button"
                className={styles.fileAction}
                disabled={busy}
                onClick={() => setPendingConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.primary}
                disabled={busy || !keptCount}
                onClick={() => void confirmToLedger().then(() => setPendingConfirm(false))}
              >
                {busy ? "Saving…" : "Confirm & save"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
