import { useCallback, useEffect, useMemo, useState } from "react";
import { listTransactions } from "../storage/db";
import { loadCategories } from "../categories/store";
import type { Category, Transaction } from "../types";
import {
  availableTaxYears,
  buildTaxStatement,
  buildTaxStatementExport,
  formatTaxMoney,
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

const SCOPES: { id: ExportScope; label: string }[] = [
  { id: "all", label: "All rows" },
  { id: "income", label: "Income" },
  { id: "expenditure", label: "Spend" },
  { id: "needsReview", label: "Needs review" },
];

function scopeLabel(scope: ExportScope): string {
  return SCOPES.find((s) => s.id === scope)?.label ?? scope;
}

/** Export workspace — tax statement + ledger formats, then local Blob download. */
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
  const rangeInvalid = !!(range.from && range.to && range.from > range.to);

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
      const years = availableTaxYears(txns, 2025);
      if (!years.includes(2025) && years[0]) setTaxYear(years[0]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const ranged = useMemo(() => filterByRange(rows ?? [], range), [rows, range]);
  const scoped = useMemo(() => (rangeInvalid ? [] : filterByScope(ranged, scope)), [ranged, scope, rangeInvalid]);
  const summary = useMemo(() => summarizeScope(scoped), [scoped]);
  const taxYears = useMemo(() => availableTaxYears(rows ?? [], 2025), [rows]);
  const taxStatement = useMemo(
    () => buildTaxStatement(rows ?? [], taxYear, categories),
    [rows, taxYear, categories],
  );
  const monthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && busy === null) setPending(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, busy]);
  const total = rows?.length ?? null;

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
        setMessage(
          `Downloaded ${filename} · ${slice.length} of ${txns.length} rows · scope: ${scopeLabel(scope)} · this device only`,
        );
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
      const { blob, filename, statement } = buildTaxStatementExport(txns, taxYear, cats);
      downloadBlob(blob, filename);
      setMessage(
        `Downloaded ${filename} · tax year ${taxYear} · ${statement.rowCount} ledger rows · Statement + Monthly + Detail sheets`,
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
        <div className={styles.banner} role="note">
          <span className={styles.bannerDot} aria-hidden />
          Downloads stay on this device. Nothing is uploaded.
        </div>

        <section className={styles.taxCard} aria-labelledby="tax-statement-title">
          <div className={styles.cardHead}>
            <span id="tax-statement-title">Income &amp; expenditure statement</span>
            <span className={styles.muted}>Editable Excel · annual + monthly</span>
          </div>
          <div className={styles.taxToolbar}>
            <label className={styles.taxYear}>
              Tax year
              <select
                value={taxYear}
                aria-label="Tax year"
                onChange={(e) => setTaxYear(Number(e.target.value))}
              >
                {taxYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </label>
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
            <button
              type="button"
              className={styles.primary}
              disabled={busy !== null}
              onClick={() => void runTaxExport()}
            >
              {busy === "tax-xlsx" ? "Preparing…" : "Download Excel"}
            </button>
          </div>

          {taxView === "annual" ? (
            <div className={styles.taxPreview} role="table" aria-label={taxStatement.title}>
              <p className={styles.taxTitle}>{taxStatement.title}</p>
              <ul className={styles.taxLines}>
                {taxStatement.lines.map((line) => (
                  <li
                    key={line.id}
                    className={
                      line.id === "total-expenses" || line.id === "net"
                        ? styles.taxLineStrong
                        : styles.taxLine
                    }
                  >
                    <span>{line.label}</span>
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
                    {monthLabels.map((m) => (
                      <th key={m} scope="col">{m}</th>
                    ))}
                    <th scope="col">Year</th>
                  </tr>
                </thead>
                <tbody>
                  {taxStatement.lines
                    .filter((l) => l.id !== "total-expenses" && l.id !== "net")
                    .map((line) => {
                      const months =
                        line.id === "income"
                          ? taxStatement.monthly.byLine.income
                          : taxStatement.monthly.byLine[line.id as keyof typeof taxStatement.monthly.byLine];
                      const year = months.reduce((a, b) => a + b, 0);
                      return (
                        <tr key={line.id}>
                          <th scope="row">{line.label}</th>
                          {months.map((c, i) => (
                            <td key={i} className={styles.mono}>{formatTaxMoney(c)}</td>
                          ))}
                          <td className={styles.mono}>{formatTaxMoney(year)}</td>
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
            Vendor rules map stores like Home Depot → Supplies and materials, Boost Mobile → Phone and internet.
            Apply rules from Categories, then download. Workbook includes Statement, Monthly, and Detail sheets.
            {taxStatement.uncategorizedSpendCount > 0
              ? ` ${taxStatement.uncategorizedSpendCount} spend row${taxStatement.uncategorizedSpendCount === 1 ? "" : "s"} still uncategorized.`
              : null}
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
            <span>Export formats</span>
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
        <p className={styles.h}>Tax statement</p>
        <ul className={styles.facts}>
          <li>Annual I&amp;E lines for the selected tax year</li>
          <li>Monthly sheet breaks each line across Jan–Dec</li>
          <li>Detail sheet lists every ledger row with its statement line</li>
        </ul>
        <p className={styles.h}>Before you download</p>
        <ul className={styles.facts}>
          <li>Pick a scope so you know exactly which rows leave the ledger view</li>
          <li>Confirm format + count in the dialog</li>
          <li>File is built in this browser — no upload</li>
        </ul>
        <p className={styles.h}>Privacy</p>
        <ul className={styles.facts}>
          <li>Generated on this device</li>
          <li>No network for statement data</li>
          <li>CLI reads a JSON backup only</li>
        </ul>
        <p className={styles.h}>CLI</p>
        <pre className={styles.cli}>{`statement-desk export \\
  --format csv \\
  --in ./backup.json \\
  --out ./ledger.csv`}</pre>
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
              {scoped.length === 1 ? "" : "s"} ({scopeLabel(scope)}). The file stays on this
              computer.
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
