import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listTransactions } from "../storage/db";
import { loadCategories, saveCategories } from "../categories/store";
import { addCategory } from "../categories/rules";
import type { Category, Transaction } from "../types";
import {
  EXPENSE_LINE_PRESETS,
  availableTaxYears,
  buildTaxStatement,
  buildTaxStatementExport,
  customLinesAsDefs,
  formatTaxMoney,
  getYearWorksheet,
  loadWorksheetStore,
  parseMoneyToCents,
  pickDefaultTaxYear,
  saveWorksheetStore,
  setYearWorksheet,
  slugLineId,
  taxYearRowCounts,
  type YearWorksheet,
} from "../reports";
import { downloadBlob } from "./download";
import { buildExport, type ExportFormat } from "./formats";
import { filterByRange, filterByScope, summarizeScope, type DateRange, type ExportScope } from "./scope";
import { formatMoney } from "../spreadsheet/format";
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
    detail: "Flat ledger · date, description, amount, type, category",
    primary: true,
  },
  {
    format: "xlsx",
    label: "XLSX",
    detail: "By category (Vehicle, Advertising, …) then Ledger rows",
  },
  {
    format: "pdf",
    label: "PDF summary",
    detail: "Spend by tax category (Vehicle, Advertising, …) then total",
  },
  { format: "json", label: "JSON backup", detail: "Full ledger dump for restore" },
  {
    format: "qb-csv",
    label: "QuickBooks CSV",
    detail: "Date, Description, signed amount only · no category column",
  },
];

const SCOPES: { id: ExportScope; label: string }[] = [
  { id: "all", label: "All rows" },
  { id: "income", label: "Income" },
  { id: "expenditure", label: "Spend" },
  { id: "needsReview", label: "Needs review" },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function scopeLabel(scope: ExportScope): string {
  return SCOPES.find((s) => s.id === scope)?.label ?? scope;
}

/** Export workspace — editable tax worksheet + ledger formats. */
export function ExportPanel() {
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [scope, setScope] = useState<ExportScope>("all");
  const [busy, setBusy] = useState<ExportFormat | "tax-xlsx" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<ExportFormat | null>(null);
  const [range, setRange] = useState<DateRange>({});
  const [taxYear, setTaxYear] = useState(2025);
  const [taxView, setTaxView] = useState<"annual" | "monthly">("annual");
  const [worksheet, setWorksheet] = useState<YearWorksheet>({ customLines: [], overrides: {} });
  const [addOpen, setAddOpen] = useState(false);
  const [customName, setCustomName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const addRef = useRef<HTMLDivElement>(null);
  const rangeInvalid = !!(range.from && range.to && range.from > range.to);

  const persistWorksheet = useCallback((year: number, next: YearWorksheet) => {
    setWorksheet(next);
    const store = setYearWorksheet(loadWorksheetStore(), year, next);
    saveWorksheetStore(store);
  }, []);

  const refresh = useCallback(async () => {
    const [txns, cats] = await Promise.all([listTransactions(), loadCategories()]);
    setRows(txns);
    setCategories(cats);
    return txns;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([listTransactions(), loadCategories()]).then(([txns, cats]) => {
      if (cancelled) return;
      setRows(txns);
      setCategories(cats);
      // Use the year that actually has ledger rows — not a hard-coded empty year.
      const y = pickDefaultTaxYear(txns, new Date().getFullYear());
      setTaxYear(y);
      setWorksheet(getYearWorksheet(loadWorksheetStore(), y));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setWorksheet(getYearWorksheet(loadWorksheetStore(), taxYear));
    setEditingId(null);
    setAddOpen(false);
  }, [taxYear]);

  useEffect(() => {
    if (!addOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!addRef.current?.contains(e.target as Node)) setAddOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [addOpen]);

  const ranged = useMemo(() => filterByRange(rows ?? [], range), [rows, range]);
  const scoped = useMemo(() => (rangeInvalid ? [] : filterByScope(ranged, scope)), [ranged, scope, rangeInvalid]);
  const summary = useMemo(() => summarizeScope(scoped), [scoped]);
  const taxYears = useMemo(
    () => availableTaxYears(rows ?? [], new Date().getFullYear()),
    [rows],
  );
  const yearCounts = useMemo(() => taxYearRowCounts(rows ?? []), [rows]);
  const extraLines = useMemo(() => customLinesAsDefs(worksheet), [worksheet]);
  const taxOpts = useMemo(
    () => ({ categories, extraLines, overrides: worksheet.overrides }),
    [categories, extraLines, worksheet.overrides],
  );
  const taxStatement = useMemo(
    () => buildTaxStatement(rows ?? [], taxYear, taxOpts),
    [rows, taxYear, taxOpts],
  );
  const yearsWithData = useMemo(
    () => taxYears.filter((y) => (yearCounts.get(y) ?? 0) > 0),
    [taxYears, yearCounts],
  );
  const editedCount = taxStatement.lines.filter((l) => l.edited).length;
  const existingLineIds = useMemo(
    () => new Set(taxStatement.lineDefs.map((l) => l.id)),
    [taxStatement.lineDefs],
  );

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && busy === null) setPending(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, busy]);
  const total = rows?.length ?? null;

  const beginEdit = (id: string, cents: number) => {
    setEditingId(id);
    setDraft((Math.abs(cents) / 100).toFixed(2));
  };

  const commitEdit = (id: string) => {
    const cents = parseMoneyToCents(draft);
    setEditingId(null);
    if (cents === null) return;
    const line = taxStatement.lines.find((l) => l.id === id);
    if (!line || line.kind === "total" || line.kind === "net") return;
    if (cents === line.ledgerCents) {
      const { [id]: _, ...rest } = worksheet.overrides;
      persistWorksheet(taxYear, { ...worksheet, overrides: rest });
      return;
    }
    persistWorksheet(taxYear, {
      ...worksheet,
      overrides: { ...worksheet.overrides, [id]: cents },
    });
  };

  const resetEdits = () => {
    persistWorksheet(taxYear, { ...worksheet, overrides: {} });
  };

  const ensureCategory = async (id: string, name: string) => {
    let cats = await loadCategories();
    if (!cats.some((c) => c.id === id || c.name.toLowerCase() === name.toLowerCase())) {
      try {
        cats = addCategory(cats, name, "expenditure");
        // Prefer stable id matching tax line when possible
        const created = cats[cats.length - 1];
        if (created && created.id !== id && !cats.some((c) => c.id === id)) {
          cats = cats.map((c) => (c.id === created.id ? { ...c, id } : c));
        }
        await saveCategories(cats);
      } catch {
        /* name may already exist */
        cats = await loadCategories();
      }
    }
    setCategories(cats);
    return cats;
  };

  const addExpenseLine = async (label: string) => {
    const name = label.trim();
    if (!name) return;
    const taken = [...existingLineIds, ...worksheet.customLines.map((l) => l.id)];
    const id = slugLineId(name, taken);
    if (existingLineIds.has(id) || worksheet.customLines.some((l) => l.id === id)) {
      setMessage(`“${name}” is already on the statement.`);
      setAddOpen(false);
      return;
    }
    await ensureCategory(id, name);
    persistWorksheet(taxYear, {
      ...worksheet,
      customLines: [...worksheet.customLines, { id, label: name }],
    });
    setAddOpen(false);
    setCustomName("");
    setTaxView("annual");
    setEditingId(id);
    setDraft("0.00");
    setMessage(`Added “${name}” — enter an amount, then download when ready.`);
  };

  const removeCustomLine = (id: string) => {
    const { [id]: _, ...overrides } = worksheet.overrides;
    persistWorksheet(taxYear, {
      customLines: worksheet.customLines.filter((l) => l.id !== id),
      overrides,
    });
  };

  const runExport = useCallback(
    async (format: ExportFormat) => {
      setBusy(format);
      setMessage(null);
      setPending(null);
      try {
        const txns = await refresh();
        const slice = filterByScope(filterByRange(txns, range), scope);
        if (slice.length === 0) {
          setMessage("Nothing to export for this scope. Change scope or add ledger rows first.");
          return;
        }
        const { blob, filename } = buildExport(format, slice);
        downloadBlob(blob, filename);
        setMessage(`Downloaded ${filename} · ${slice.length} of ${txns.length} rows · ${scopeLabel(scope)}`);
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "Export failed.");
      } finally {
        setBusy(null);
      }
    },
    [refresh, scope, range],
  );

  const runTaxExport = useCallback(async () => {
    setBusy("tax-xlsx");
    setMessage(null);
    try {
      const txns = await refresh();
      const cats = await loadCategories();
      const yearSheet = getYearWorksheet(loadWorksheetStore(), taxYear);
      const { blob, filename, statement } = buildTaxStatementExport(txns, taxYear, cats, {
        extraLines: customLinesAsDefs(yearSheet),
        overrides: yearSheet.overrides,
      });
      if (statement.rowCount === 0) {
        const better = pickDefaultTaxYear(txns, taxYear);
        setMessage(
          better !== taxYear
            ? `No ledger rows in ${taxYear}. Switch tax year to ${better} (where your imports are), then download again.`
            : `No ledger rows in ${taxYear} yet. Import a statement first, then download Excel.`,
        );
        return;
      }
      downloadBlob(blob, filename);
      setMessage(
        `Downloaded ${filename} · tax year ${taxYear} · ${statement.rowCount} ledger row${
          statement.rowCount === 1 ? "" : "s"
        } rolled up`,
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Tax statement export failed.");
    } finally {
      setBusy(null);
    }
  }, [refresh, taxYear]);

  return (
    <div className={styles.page}>
      <section className={styles.main}>
        <section className={styles.taxCard} aria-labelledby="tax-statement-title">
          <div className={styles.taxHero}>
            <div>
              <p className={styles.taxEyebrow}>Worksheet</p>
              <h2 id="tax-statement-title" className={styles.taxHeading}>
                Income &amp; expenditure
              </h2>
              <p className={styles.taxSub}>
                Edit amounts and add expense lines before you download.
              </p>
            </div>
            <div className={styles.taxHeroActions}>
              <label className={styles.taxYear}>
                <span>Tax year</span>
                <select
                  value={taxYear}
                  aria-label="Tax year"
                  onChange={(e) => setTaxYear(Number(e.target.value))}
                >
                  {taxYears.map((y) => {
                    const n = yearCounts.get(y) ?? 0;
                    return (
                      <option key={y} value={y}>
                        {n > 0 ? `${y} · ${n} rows` : `${y} · empty`}
                      </option>
                    );
                  })}
                </select>
              </label>
              <button
                type="button"
                className={styles.primary}
                disabled={busy !== null || taxStatement.rowCount === 0}
                title={
                  taxStatement.rowCount === 0
                    ? `No ledger rows in ${taxYear}. Switch to a year with imports first.`
                    : undefined
                }
                onClick={() => void runTaxExport()}
              >
                {busy === "tax-xlsx" ? "Preparing…" : "Download Excel"}
              </button>
            </div>
          </div>

          {taxStatement.rowCount === 0 ? (
            <div className={styles.taxEmpty} role="status">
              <p>
                <strong>Nothing to roll up for {taxYear}.</strong> The worksheet stays at $0.00 until
                this tax year has ledger rows.
              </p>
              {yearsWithData.length > 0 ? (
                <p>
                  Your imports are in{" "}
                  {yearsWithData.map((y, i) => (
                    <span key={y}>
                      {i > 0 ? ", " : ""}
                      <button
                        type="button"
                        className={styles.yearJump}
                        onClick={() => setTaxYear(y)}
                      >
                        {y}
                      </button>
                    </span>
                  ))}
                  . Switch year, then download Excel.
                </p>
              ) : (
                <p>Import a statement on the Import page first.</p>
              )}
            </div>
          ) : null}

          <div className={styles.taxToolbar}>
            <div className={styles.taxView} role="group" aria-label="Statement view">
              <button
                type="button"
                className={taxView === "annual" ? styles.scopeActive : styles.scopeBtn}
                aria-pressed={taxView === "annual"}
                onClick={() => setTaxView("annual")}
              >
                Annual
              </button>
              <button
                type="button"
                className={taxView === "monthly" ? styles.scopeActive : styles.scopeBtn}
                aria-pressed={taxView === "monthly"}
                onClick={() => setTaxView("monthly")}
              >
                Monthly
              </button>
            </div>
            <div className={styles.taxTools} ref={addRef}>
              {editedCount > 0 ? (
                <button type="button" className={styles.ghostBtn} onClick={resetEdits}>
                  Reset {editedCount} edit{editedCount === 1 ? "" : "s"}
                </button>
              ) : null}
              <button
                type="button"
                className={styles.ghostBtn}
                aria-expanded={addOpen}
                onClick={() => setAddOpen((o) => !o)}
              >
                Add expense line
              </button>
              {addOpen ? (
                <div className={styles.addMenu} role="menu" aria-label="Add expense line">
                  {EXPENSE_LINE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      role="menuitem"
                      className={styles.addItem}
                      disabled={existingLineIds.has(slugLineId(p.label, []))}
                      onClick={() => void addExpenseLine(p.label)}
                    >
                      {p.label}
                    </button>
                  ))}
                  <div className={styles.addCustom}>
                    <input
                      value={customName}
                      placeholder="Custom expense name"
                      aria-label="Custom expense name"
                      onChange={(e) => setCustomName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void addExpenseLine(customName);
                      }}
                    />
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={!customName.trim()}
                      onClick={() => void addExpenseLine(customName)}
                    >
                      Add
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {taxView === "annual" ? (
            <div className={styles.taxPreview}>
              <p className={styles.taxTitle}>Income and Expenditure Statement</p>
              <p className={styles.taxYearLine}>Tax Year {taxYear}</p>
              <ul className={styles.taxLines} aria-label={taxStatement.title}>
                <li className={styles.taxSection} aria-hidden="true">
                  <span>Income</span>
                </li>
                {taxStatement.lines
                  .filter((l) => l.kind === "income")
                  .map((line) => {
                    const custom = worksheet.customLines.some((c) => c.id === line.id);
                    return (
                      <li key={line.id} className={styles.taxLine}>
                        <span className={styles.taxLabel}>
                          {line.label}
                          {line.edited ? <em className={styles.editedTag}>Edited</em> : null}
                          {custom ? (
                            <button
                              type="button"
                              className={styles.removeLine}
                              aria-label={`Remove ${line.label}`}
                              onClick={() => removeCustomLine(line.id)}
                            >
                              Remove
                            </button>
                          ) : null}
                        </span>
                        {editingId === line.id ? (
                          <input
                            className={styles.taxInput}
                            value={draft}
                            autoFocus
                            data-line-id={line.id}
                            aria-label={`Amount for ${line.label}`}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={() => commitEdit(line.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitEdit(line.id);
                              }
                              if (e.key === "Escape") setEditingId(null);
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            className={styles.taxAmountBtn}
                            data-line-id={line.id}
                            onClick={() => beginEdit(line.id, line.cents)}
                          >
                            <span className={styles.mono}>{formatTaxMoney(line.cents)}</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                <li className={styles.taxLineStrong}>
                  <span className={styles.taxLabel}>Total income</span>
                  <span className={styles.mono}>{formatTaxMoney(taxStatement.incomeCents)}</span>
                </li>

                <li className={styles.taxSection} aria-hidden="true">
                  <span>Expenses</span>
                </li>
                {taxStatement.lines
                  .filter((l) => l.kind === "expense")
                  .map((line) => {
                    const custom = worksheet.customLines.some((c) => c.id === line.id);
                    return (
                      <li key={line.id} className={styles.taxLine}>
                        <span className={styles.taxLabel}>
                          {line.label}
                          {line.edited ? <em className={styles.editedTag}>Edited</em> : null}
                          {custom ? (
                            <button
                              type="button"
                              className={styles.removeLine}
                              aria-label={`Remove ${line.label}`}
                              onClick={() => removeCustomLine(line.id)}
                            >
                              Remove
                            </button>
                          ) : null}
                        </span>
                        {editingId === line.id ? (
                          <input
                            className={styles.taxInput}
                            value={draft}
                            autoFocus
                            data-line-id={line.id}
                            aria-label={`Amount for ${line.label}`}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={() => commitEdit(line.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitEdit(line.id);
                              }
                              if (e.key === "Escape") setEditingId(null);
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            className={styles.taxAmountBtn}
                            data-line-id={line.id}
                            onClick={() => beginEdit(line.id, line.cents)}
                          >
                            <span className={styles.mono}>{formatTaxMoney(line.cents)}</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                {taxStatement.lines
                  .filter((l) => l.kind === "total" || l.kind === "net")
                  .map((line) => (
                    <li
                      key={line.id}
                      className={line.kind === "net" ? styles.taxLineNet : styles.taxLineStrong}
                    >
                      <span className={styles.taxLabel}>{line.label}</span>
                      <span className={styles.mono}>{formatTaxMoney(line.cents)}</span>
                    </li>
                  ))}
              </ul>
            </div>
          ) : (
            <div className={styles.taxMonthlyWrap}>
              <table className={styles.taxMonthly}>
                <thead>
                  <tr>
                    <th scope="col">Line</th>
                    {MONTHS.map((m) => (
                      <th key={m} scope="col">{m}</th>
                    ))}
                    <th scope="col">Year</th>
                  </tr>
                </thead>
                <tbody>
                  {taxStatement.lines
                    .filter((l) => l.kind === "income" || l.kind === "expense")
                    .map((line) => {
                      const months = taxStatement.monthly.byLine[line.id] ?? Array.from({ length: 12 }, () => 0);
                      return (
                        <tr key={line.id}>
                          <th scope="row">{line.label}</th>
                          {months.map((c, i) => (
                            <td key={i} className={styles.mono}>{formatTaxMoney(c)}</td>
                          ))}
                          <td className={styles.mono}>{formatTaxMoney(line.cents)}</td>
                        </tr>
                      );
                    })}
                  <tr className={styles.taxMonthlyTotal}>
                    <th scope="row">Total expenses</th>
                    {taxStatement.monthly.totalExpenses.map((c, i) => (
                      <td key={i} className={styles.mono}>{formatTaxMoney(c)}</td>
                    ))}
                    <td className={styles.mono}>{formatTaxMoney(taxStatement.totalExpenseCents)}</td>
                  </tr>
                  <tr className={styles.taxMonthlyTotal}>
                    <th scope="row">Income minus expenses</th>
                    {taxStatement.monthly.net.map((c, i) => (
                      <td key={i} className={styles.mono}>{formatTaxMoney(c)}</td>
                    ))}
                    <td className={styles.mono}>{formatTaxMoney(taxStatement.netCents)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <p className={styles.taxHint}>
            Click any amount to edit · Add intermittent, discretionary, or custom lines · Download uses your worksheet
            {taxStatement.uncategorizedSpendCount > 0
              ? ` · ${taxStatement.uncategorizedSpendCount} uncategorized spend row${taxStatement.uncategorizedSpendCount === 1 ? "" : "s"} in the ledger`
              : ""}
          </p>
        </section>

        <div className={styles.scopeBar} role="group" aria-label="Export scope">
          {SCOPES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={scope === s.id ? styles.scopeActive : styles.scopeBtn}
              aria-pressed={scope === s.id}
              onClick={() => setScope(s.id)}
            >
              {s.label}
              <span className={styles.scopeCount}>
                {rows === null ? "…" : filterByScope(ranged, s.id).length}
              </span>
            </button>
          ))}
        </div>

        <div className={styles.rangeBar} role="group" aria-label="Date range">
          <label>
            From
            <input type="date" className={styles.dateInput} value={range.from ?? ""} aria-invalid={rangeInvalid}
              onChange={(e) => setRange((r) => ({ ...r, from: e.target.value || undefined }))} />
          </label>
          <label>
            To
            <input type="date" className={styles.dateInput} value={range.to ?? ""} aria-invalid={rangeInvalid}
              onChange={(e) => setRange((r) => ({ ...r, to: e.target.value || undefined }))} />
          </label>
          {range.from || range.to ? (
            <button type="button" className={styles.btn} onClick={() => setRange({})}>Clear dates</button>
          ) : (
            <span className={styles.muted}>All dates</span>
          )}
          {rangeInvalid ? <span className={styles.rangeError} role="alert">“From” is after “To”.</span> : null}
        </div>

        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span>Ledger formats</span>
            <span className={styles.muted}>
              Exporting{" "}
              <strong className={styles.mono}>{scoped.length.toLocaleString()}</strong>
              {total !== null ? (
                <>
                  {" "}
                  of <strong className={styles.mono}>{total.toLocaleString()}</strong>
                </>
              ) : null}{" "}
              · {scopeLabel(scope)}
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
                  disabled={busy !== null || scoped.length === 0}
                  onClick={() => setPending(format)}
                >
                  {busy === format ? "Preparing…" : "Download"}
                </button>
              </span>
            </div>
          ))}
          {rows !== null && scoped.length === 0 ? (
            <div className={styles.emptyScope} role="status">
              No rows in this scope. Switch scope above, or import transactions first.
            </div>
          ) : null}
        </div>

        {message ? (
          <p className={styles.status} aria-live="polite">
            {message}
          </p>
        ) : null}
      </section>

      <aside className={styles.side}>
        <p className={styles.h}>Worksheet</p>
        <dl className={styles.sideStats}>
          <div>
            <dt>Income</dt>
            <dd className={styles.mono}>{formatTaxMoney(taxStatement.incomeCents)}</dd>
          </div>
          <div>
            <dt>Expenses</dt>
            <dd className={styles.mono}>{formatTaxMoney(taxStatement.totalExpenseCents)}</dd>
          </div>
          <div>
            <dt>Net</dt>
            <dd className={styles.mono}>{formatTaxMoney(taxStatement.netCents)}</dd>
          </div>
          <div>
            <dt>Edits</dt>
            <dd className={styles.mono}>{editedCount}</dd>
          </div>
        </dl>
        <p className={styles.h}>Ledger formats</p>
        <ul className={styles.facts}>
          <li>CSV · XLSX · PDF · JSON · QuickBooks CSV</li>
          <li>Scope chips and dates filter the ledger dump</li>
        </ul>
      </aside>

      {pending ? (
        <div
          className={styles.confirmBackdrop}
          role="presentation"
          onClick={() => busy === null && setPending(null)}
        >
          <div
            className={styles.confirm}
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-confirm-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="export-confirm-title" className={styles.confirmTitle}>
              Confirm download
            </h2>
            <p className={styles.confirmBody}>
              Export{" "}
              <strong>
                {MENU.find((m) => m.format === pending)?.label ?? pending}
              </strong>{" "}
              with{" "}
              <strong className={styles.mono}>{scoped.length}</strong> row
              {scoped.length === 1 ? "" : "s"} ({scopeLabel(scope)}).
            </p>
            <dl className={styles.summary}>
              <dt>Dates</dt>
              <dd className={styles.mono}>{summary.first ? `${summary.first} → ${summary.last}` : "—"}</dd>
              <dt>Income</dt>
              <dd className={styles.mono}>{formatMoney(summary.incomeCents / 100)}</dd>
              <dt>Spend</dt>
              <dd className={styles.mono}>{formatMoney(summary.spendCents / 100)}</dd>
              <dt>Needs review</dt>
              <dd className={styles.mono}>{summary.needsReview}</dd>
            </dl>
            <div className={styles.confirmActions}>
              <button
                type="button"
                className={styles.btn}
                disabled={busy !== null}
                onClick={() => setPending(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.primary}
                disabled={busy !== null}
                onClick={() => void runExport(pending)}
              >
                {busy === pending ? "Preparing…" : "Download file"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
