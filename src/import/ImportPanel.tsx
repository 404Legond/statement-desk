import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { applyRules } from "../categories/rules";
import { loadCategories, loadRules } from "../categories/store";
import { candidateCents, importFingerprint, markDuplicates as annotateDuplicates } from "./candidates";
import { centsToNumber, formatCents, parseToCents } from "../money";
import {
  listTransactions,
  listDeletedImportKeys,
  getKeepOriginals,
  putStatement,
  deleteStatement,
  updateStatementRetained,
  upsertTransactions,
  type StoredStatement,
} from "../storage/db";
import type { Category, Transaction } from "../types";
import { isValidDate, parseAmount } from "../spreadsheet/engine";
import styles from "./ImportPanel.module.css";
import { conventionLabel, parseBankCsv, type AmountMode } from "./csv";
import type { DateOrder } from "./dates";
import type { AccountKind } from "./reconcile";
import {
  extractPdfText,
  parseStatementText,
  type TextCandidate,
} from "./extractPdfText";
import { checkBalances } from "./reconcile";

const GUIDE = ["Select", "Extract", "Review", "Confirm"] as const;

const PIPELINE = [
  "Reading file",
  "Detecting pages",
  "Extracting text",
  "Finding transactions",
  "Checking totals",
  "Ready for review",
] as const;

const ACCEPT = ".pdf,.csv,text/csv,image/png,image/jpeg,image/jpg,application/pdf";

type ReviewKind = "income" | "spend" | "transfer" | "refund";

function reviewKind(row: TextCandidate): ReviewKind {
  if (row.transfer || row.categoryId === "transfers") return "transfer";
  if (row.categoryId === "refund") return "refund";
  return row.type === "income" ? "income" : "spend";
}

function applyReviewKind(row: TextCandidate, kind: ReviewKind): TextCandidate {
  switch (kind) {
    case "income":
      return {
        ...row,
        type: "income",
        transfer: false,
        categoryId: row.categoryId === "transfers" || row.categoryId === "refund" ? undefined : row.categoryId,
      };
    case "spend":
      return {
        ...row,
        type: "expenditure",
        transfer: false,
        categoryId: row.categoryId === "transfers" || row.categoryId === "refund" ? undefined : row.categoryId,
      };
    case "transfer":
      return { ...row, type: "expenditure", transfer: true, categoryId: "transfers" };
    case "refund":
      return { ...row, type: "income", transfer: false, categoryId: "refund" };
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

type Props = { onCommitted?: () => void };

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
  if (t.includes("csv") || name.endsWith(".csv")) return "CSV";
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
    name.endsWith(".jpeg") ||
    t.includes("csv") ||
    name.endsWith(".csv")
  );
}

function isCsvFile(file: File): boolean {
  return file.type.toLowerCase().includes("csv") || file.name.toLowerCase().endsWith(".csv");
}

function isPdfFile(file: File): boolean {
  return file.type.toLowerCase().includes("pdf") || file.name.toLowerCase().endsWith(".pdf");
}

/** Full-width import workspace. Files stay local; nothing leaves the device. */
export function ImportPanel({ onCommitted }: Props = {}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [statementId, setStatementId] = useState<string | null>(null);
  const [keep, setKeep] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [amountMode, setAmountMode] = useState<AmountMode | null>(null);
  const [openingCents, setOpeningCents] = useState<number | null>(null);
  const [closingCents, setClosingCents] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [processState, setProcessState] = useState<ProcessState>("idle");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(-1);
  const [candidates, setCandidates] = useState<TextCandidate[]>([]);
  /** Ledger rows at extract time; edits re-check duplicates against them. */
  const existingRef = useRef<Awaited<ReturnType<typeof listTransactions>>>([]);
  const tombstonesRef = useRef<string[]>([]);
  const dateOrderRef = useRef<DateOrder | undefined>(undefined);
  const [dateOrderLabel, setDateOrderLabel] = useState<DateOrder>("mdy");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [accountKind, setAccountKind] = useState<AccountKind>("asset");
  const [knownAccounts, setKnownAccounts] = useState<string[]>([]);
  const [reviewCats, setReviewCats] = useState<Category[]>([]);
  /** Apply an edit to one row and re-run its duplicate check, so an edit can't hide (or create) a dup. */
  const stampAccount = (rows: TextCandidate[]): TextCandidate[] => {
    const account = accountName.trim();
    return rows.map((row) => {
      const next = { ...row, account: account || undefined };
      next.importKey = importFingerprint(next);
      return next;
    });
  };
  const editRow = (key: string, patch: (x: TextCandidate) => TextCandidate) =>
    setCandidates((prev) => annotateDuplicates(stampAccount(prev.map((x) => (x.key === key ? patch(x) : x))), existingRef.current, tombstonesRef.current));

  useEffect(() => {
    void getKeepOriginals().then(setKeep).catch(() => {});
    void loadCategories().then(setReviewCats).catch(() => {});
  }, []);
  const [extractMeta, setExtractMeta] = useState<string | null>(null);
  const [confirmedCount, setConfirmedCount] = useState(0);
  const [reviewFilter, setReviewFilter] = useState<"all" | "kept" | "duplicates">("all");
  const [pendingConfirm, setPendingConfirm] = useState(false);

  const keptCount = useMemo(() => candidates.filter((c) => c.keep).length, [candidates]);
  const dupCount = useMemo(() => candidates.filter((c) => c.duplicate).length, [candidates]);
  const keptTotals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const c of candidates) {
      if (!c.keep) continue;
      const cents = candidateCents(c);
      if (c.type === "income") inc += cents;
      else exp += cents;
    }
    return { inc, exp };
  }, [candidates]);
  const balance = useMemo(
    () => checkBalances({ openingCents, closingCents, rows: candidates, accountKind }),
    [openingCents, closingCents, candidates, accountKind],
  );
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
    setAmountMode(null);
    setOpeningCents(null);
    setClosingCents(null);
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
        setStatusMsg("Choose a CSV, PDF, JPG, or PNG statement (up to 50 MB).");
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
          blob: keep ? next : undefined,
          createdAt: new Date().toISOString(),
        };
        await putStatement(record);
        setFile(next);
        setStatementId(id);
        setProcessState("idle");
        setActiveStep(0);
        setStatusMsg(
          "File ready. Click Process statement to extract rows.",
        );
      } catch (e) {
        setFile(null);
        setStatementId(null);
        setProcessState("error");
        setStatusMsg(
          e instanceof Error ? e.message : "Could not store that file.",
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
      const existing = await listTransactions();
      existingRef.current = existing;
      tombstonesRef.current = await listDeletedImportKeys();
      setKnownAccounts([...new Set(existing.map((row) => row.account).filter((name): name is string => Boolean(name)))].sort());
      if (isCsvFile(file)) {
        const text = await file.text();
        const parsed = parseBankCsv(text, { dateOrder: dateOrderRef.current });
        setAmountMode(parsed.amountMode);
        setOpeningCents(parsed.openingCents);
        setClosingCents(parsed.closingCents);
        const marked = annotateDuplicates(stampAccount(parsed.candidates), existing, tombstonesRef.current);
        setCandidates(marked);
        setWarnings(parsed.warnings);
        setAccountKind(parsed.accountKind);
        setExtractMeta(`${parsed.candidates.length} row${parsed.candidates.length === 1 ? "" : "s"} from CSV · ${conventionLabel(parsed.amountMode)}`);
        const problem = [...parsed.errors.map((e) => `Line ${e.line}: ${e.message}`), ...parsed.warnings].slice(0, 6).join(" ");
        if (!marked.length) {
          setProcessState("error");
          setActiveStep(3);
          setStatusMsg(problem || "No transactions were found in that CSV.");
          return;
        }
        setActiveStep(5);
        setProcessState("idle");
        setStatusMsg(
          problem
            ? `Preview ${marked.length} row${marked.length === 1 ? "" : "s"}. ${problem}`
            : `Preview ${marked.length} row${marked.length === 1 ? "" : "s"} from this CSV. ${conventionLabel(parsed.amountMode)}.`,
        );
        return;
      }
      if (!isPdfFile(file)) {
        setActiveStep(2);
        setProcessState("ocr-pending");
        setStatusMsg(
          "Image OCR isn’t hooked up yet. Drop a text PDF, or keep this file for later.",
        );
        return;
      }
      const data = await file.arrayBuffer();
      setActiveStep(2);
      const extracted = await extractPdfText(data);
      setActiveStep(3);
      const parsedText = parseStatementText(extracted.fullText, { dateOrder: dateOrderRef.current });
      setWarnings(parsedText.warnings);
      setAmountMode(parsedText.amountMode ?? { kind: "magnitude" });
      if (parsedText.accountKind) setAccountKind(parsedText.accountKind);
      setDateOrderLabel(parsedText.dateOrder);
      dateOrderRef.current = parsedText.dateOrder;
      setOpeningCents(parsedText.openingCents);
      setClosingCents(parsedText.closingCents);
      const marked = annotateDuplicates(stampAccount(parsedText.candidates), existing, tombstonesRef.current);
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
            ? `Preview ${marked.length} row${marked.length === 1 ? "" : "s"} — ${dupCount} possible duplicate${dupCount === 1 ? "" : "s"} left unchecked.`
            : `Preview ${marked.length} row${marked.length === 1 ? "" : "s"}. Confirm what should go on the ledger.`,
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
      const account = accountName.trim();
      let rows: Transaction[] = kept.map((c) => {
        const cents = candidateCents(c);
        return {
          id: crypto.randomUUID(),
          date: c.date,
          description: c.description,
          amount: centsToNumber(cents),
          amountCents: cents,
          type: c.type,
          category: c.categoryId || (c.transfer ? "transfers" : ""),
          account: account || undefined,
          importKey: c.importKey,
          needsReview: true,
          sourceStatementId: statementId ?? undefined,
          createdAt: now,
          updatedAt: now,
        };
      });
      try {
        const [cats, rules] = await Promise.all([loadCategories(), loadRules()]);
        const suggested = applyRules(rows, rules, cats);
        if (suggested.length) {
          const byId = new Map(suggested.map((t) => [t.id, t]));
          rows = rows.map((t) => byId.get(t.id) ?? t);
        }
      } catch {
        /* rules are optional; rows still save uncategorized */
      }
      await upsertTransactions(rows, `Imported ${rows.length} row${rows.length === 1 ? "" : "s"} from ${file?.name ?? "a statement"}`);
      onCommitted?.();
      if (!keep && statementId) {
        // Privacy: drop the original file once rows are saved unless the user chose to keep it.
        await deleteStatement(statementId).catch(() => {});
      }
      setConfirmedCount(rows.length);
      setProcessState("confirmed");
      setStatusMsg(
        `Added ${rows.length} row${rows.length === 1 ? "" : "s"} to the ledger. ${rows.filter((r) => r.category).length} matched a rule. The rest stay Needs review until you categorize them.`,
      );
    } catch (e) {
      setProcessState("error");
      setStatusMsg(e instanceof Error ? e.message : "Could not save rows to the ledger.");
    } finally {
      setBusy(false);
    }
  };

  const dropMeta = file
    ? `${formatBytes(file.size)} · ${mimeLabel(file)}`
    : "or click to choose · CSV, PDF, JPG, PNG · up to 50 MB · never uploaded";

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
                  {formatBytes(file.size)} · {keep ? "Kept after import" : "Cleared after import"}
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
                  <span>CSV</span>
                  <span>PDF</span>
                  <span>JPG</span>
                  <span>PNG</span>
                  <span>CSV / PDF</span>
                </div>
              </div>
              <button
                type="button"
                className={styles.dropBrowse}
                onClick={(e) => {
                  e.stopPropagation();
                  input.current?.click();
                }}
              >
                Choose file
              </button>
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
                      ? "Extracting…"
                      : "Status"}
            </strong>
            <span>{statusMsg}</span>
            {file && isPdfFile(file) && extractMeta && (
              <span className={styles.statusHint}>Reading PDF text…</span>
            )}
            {file && isCsvFile(file) && extractMeta && (
              <span className={styles.statusHint}>Parsing CSV…</span>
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
                In <b className="sd-num">{formatCents(keptTotals.inc, { symbol: false })}</b> · Out{" "}
                <b className="sd-num">{formatCents(keptTotals.exp, { symbol: false })}</b>
              </span>
              {balance.status !== "unavailable" && (
                <span className={balance.status === "ok" ? styles.chip : styles.chipErr} role="status">
                  {balance.message}
                </span>
              )}
              {amountMode && (
                <span className={styles.muted}>{conventionLabel(amountMode)}</span>
              )}
              {warnings.map((warning) => (
                <span key={warning} className={styles.chipErr} role="status">{warning}</span>
              ))}
              <button
                type="button"
                className={styles.filterBtn}
                onClick={() => {
                  const next: DateOrder = dateOrderLabel === "dmy" ? "mdy" : "dmy";
                  dateOrderRef.current = next;
                  setDateOrderLabel(next);
                  void process();
                }}
              >
                Dates: {dateOrderLabel === "dmy" ? "day/month" : "month/day"} — switch
              </button>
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
                <button
                  type="button"
                  className={styles.filterBtn}
                  disabled={processState === "confirmed"}
                  onClick={() =>
                    setCandidates((prev) =>
                      annotateDuplicates(
                        stampAccount(prev.map((c) => ({ ...c, type: c.type === "income" ? "expenditure" : "income" }))),
                        existingRef.current,
                        tombstonesRef.current,
                      ),
                    )
                  }
                >
                  Flip income / spend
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
            visible.map((r) => (
              <div key={r.key} className={styles.dataRow} data-dup={r.duplicate ? "true" : undefined}>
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
                    editRow(r.key, (x) => ({ ...x, description: v }));
                  }}
                />
                <select
                  className={styles.typeSelect}
                  disabled={processState === "confirmed"}
                  aria-label={`Type for ${r.description}`}
                  value={reviewKind(r)}
                  onChange={(e) => editRow(r.key, (x) => applyReviewKind(x, e.target.value as ReviewKind))}
                >
                  <option value="income">Income</option>
                  <option value="spend">Spend</option>
                  <option value="transfer">Transfer</option>
                  <option value="refund">Refund</option>
                </select>
                <select
                  className={styles.typeSelect}
                  disabled={processState === "confirmed"}
                  aria-label={`Category for ${r.description}`}
                  value={r.categoryId ?? ""}
                  onChange={(e) => {
                    const categoryId = e.target.value;
                    const cat = reviewCats.find((item) => item.id === categoryId);
                    editRow(r.key, (x) => ({
                      ...x,
                      categoryId: categoryId || undefined,
                      transfer: cat?.id === "transfers" || cat?.taxLine === "transfer",
                      type: cat?.kind === "income" ? "income" : cat?.kind === "expenditure" ? "expenditure" : x.type,
                    }));
                  }}
                >
                  <option value="">Category…</option>
                  {reviewCats.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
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
                    const cents = parseToCents(e.currentTarget.value);
                    if (cents === null) { e.currentTarget.value = formatCents(candidateCents(r), { symbol: false, grouping: false }); e.currentTarget.setAttribute("aria-invalid", "false"); return; }
                    const abs = Math.abs(cents);
                    editRow(r.key, (x) => ({ ...x, amount: centsToNumber(abs), amountCents: abs }));
                  }}
                />
                <span className={r.duplicate ? styles.flagDup : r.note ? styles.flagDup : styles.flag}>
                  {r.note ?? (r.issue ? r.issue : r.duplicate ? "Duplicate" : r.confidence === "medium" ? "Check" : "Review")}
                </span>
              </div>
            ))
          ) : (
            <div className={styles.emptyExtract} role="status">
              {!file ? (
                <>
                  <div className={styles.emptyHead}>
                    <div>
                      <p className={styles.emptyExtractTitle}>How import works</p>
                      <p className={styles.emptyExtractText}>
                        Select a statement, extract rows, review them, then confirm into the ledger.
                      </p>
                    </div>
                    <ul className={styles.needList} aria-label="What you need">
                      <li>Text PDF preferred</li>
                      <li>Up to 50 MB</li>
                      <li>No account</li>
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
                      <p>We pull dates and amounts from the file for your review.</p>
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
                  <ul className={styles.emptyChecklist}>
                    <li>Text PDFs work best (up to 50 MB)</li>
                    <li>You review every row before it hits the ledger</li>
                    <li>Duplicates stay unchecked until you decide</li>
                  </ul>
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
                        ? "Extracting text…"
                        : "Process the statement when you’re ready, then review the extracted rows."}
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

        <p className={styles.privacyLine}>Stays on this device.</p>

        <label className={styles.accountField}>
          <span>Account name on imported rows</span>
          <input
            value={accountName}
            list="sd-accounts"
            onChange={(e) => setAccountName(e.target.value)}
            aria-label="Account name"
            placeholder="Type or pick an account"
            disabled={processState === "confirmed"}
          />
          <datalist id="sd-accounts">
            {knownAccounts.map((name) => <option key={name} value={name} />)}
          </datalist>
        </label>

        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => void onKeepChange(e.target.checked)}
          />
          Keep original statement file on this computer
        </label>

        <div className={styles.actions}>
          {candidates.length > 0 ? (
            <button
              type="button"
              className={styles.primary}
              disabled={!keptCount || busy || blankKept > 0 || processState === "confirmed"}
              aria-keyshortcuts="Control+Enter Meta+Enter"
              onClick={() => setPendingConfirm(true)}
            >
              {processState === "confirmed"
                ? `Confirmed ${confirmedCount} to ledger`
                : `Confirm ${keptCount || ""} to ledger`.replace(/\s+/g, " ").trim()}
            </button>
          ) : null}
          <button
            type="button"
            className={candidates.length > 0 ? styles.secondary : styles.primary}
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
          {candidates.length === 0 ? (
            <button
              type="button"
              className={styles.secondary}
              disabled
            >
              Confirm to ledger
            </button>
          ) : null}
          <p className={styles.kbd}>
            <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> processes, then confirms. <kbd>Esc</kbd> cancels.
          </p>
        </div>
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
              . Rows land as Needs review until you categorize them.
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
