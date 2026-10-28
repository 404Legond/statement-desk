import { useMemo, useState } from "react";
import { downloadBlob } from "../export/download";
import { textToPdf } from "../export/formats";
import { buildYearWorkbook, yearWorkbookFilename } from "../export/yearWorkbook";
import { calendarDate } from "../import/dates";
import { amountCentsOf, formatCents } from "../money";
import { saveTransaction } from "../storage/db";
import type { Category, TaxTreatment, Transaction } from "../types";
import s from "../styles/PanelPage.module.css";
import { TAX_LINES } from "./lines";
import { applyBusinessMark, buildTaxSummary, presentTaxLine, taxSummaryLines, toTaxCsv, yearBounds } from "./summary";
import styles from "./TaxPanel.module.css";

type Props = {
  transactions: Transaction[];
  categories: Category[];
  onChanged?: () => void;
};

function yearsOf(rows: Transaction[]): number[] {
  const set = new Set<number>();
  for (const row of rows) {
    const y = Number(calendarDate(row.date).slice(0, 4));
    if (y >= 1900 && y <= 2200) set.add(y);
  }
  return [...set].sort((a, b) => b - a);
}

export function TaxPanel({ transactions, categories, onChanged }: Props) {
  const years = useMemo(() => yearsOf(transactions), [transactions]);
  const [year, setYear] = useState(() => yearsOf(transactions)[0] ?? new Date().getFullYear());
  const [pendingBiz, setPendingBiz] = useState<Transaction | null>(null);
  const [lineChoice, setLineChoice] = useState("");
  const [custom, setCustom] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const summary = useMemo(
    () =>
      custom
        ? buildTaxSummary(transactions, categories, { from: from || undefined, to: to || undefined })
        : buildTaxSummary(transactions, categories, { year }),
    [transactions, categories, custom, from, to, year],
  );

  const unspecified = summary.rows.filter((r) => r.role === "unspecified").slice(0, 40);

  async function mark(tx: Transaction, treatment: TaxTreatment) {
    if (treatment === "business") {
      setPendingBiz(tx);
      setLineChoice(tx.taxLine ?? "");
      setMessage("Choose a tax line, then save. Business is not applied until you do.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await saveTransaction({ ...tx, taxTreatment: treatment, updatedAt: new Date().toISOString() });
      onChanged?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save that row.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmBusiness() {
    if (!pendingBiz) return;
    const result = applyBusinessMark(pendingBiz, lineChoice);
    if ("error" in result) {
      setMessage(result.error);
      return;
    }
    setBusy(true);
    try {
      await saveTransaction(result);
      setPendingBiz(null);
      setMessage("Marked business with the tax line you chose.");
      onChanged?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save that row.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadWorkbook() {
    setBusy(true);
    try {
      const bytes = await buildYearWorkbook(transactions, categories, year);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      downloadBlob(
        new Blob([copy], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        yearWorkbookFilename(year),
      );
      setMessage(`${yearWorkbookFilename(year)} includes every month imported so far for ${year}. Saving it again replaces the previous file.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not build the workbook.");
    } finally {
      setBusy(false);
    }
  }

  function downloadCsv() {
    const { blob } = {
      blob: new Blob([toTaxCsv(summary)], { type: "text/csv;charset=utf-8" }),
    };
    const stamp = (custom ? from || "all" : String(year));
    downloadBlob(blob, `statement-desk-tax-${stamp}.csv`);
    setMessage("Tax CSV downloaded on this device. Nothing was uploaded.");
  }

  function downloadPdf() {
    const bytes = textToPdf(taxSummaryLines(summary));
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const stamp = custom ? from || "all" : String(year);
    downloadBlob(new Blob([copy], { type: "application/pdf" }), `statement-desk-tax-${stamp}.pdf`);
    setMessage("Tax PDF downloaded on this device. Nothing was uploaded.");
  }

  function printSummary() {
    const bounds = custom ? `${from || "start"} – ${to || "end"}` : `${yearBounds(year).from} – ${yearBounds(year).to}`;
    const lineRows = summary.lines
      .map(
        (line) =>
          `<tr><td>${escapeHtml(line.form)}</td><td>${escapeHtml(line.line)}</td><td>${escapeHtml(presentTaxLine(line).label)}</td><td>${line.count}</td><td>${escapeHtml(formatCents(presentTaxLine(line).cents))}</td></tr>`,
      )
      .join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Statement Desk tax summary</title>
      <style>
        body { font: 13px/1.4 ui-sans-serif, system-ui, sans-serif; color: #1f2328; margin: 32px; }
        h1 { font-size: 20px; margin: 0 0 4px; }
        p { margin: 0 0 12px; color: #4b5160; }
        table { border-collapse: collapse; width: 100%; margin: 12px 0 20px; }
        th, td { border-bottom: 1px solid #ddd; text-align: left; padding: 6px 8px; }
        td:last-child, th:last-child { text-align: right; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; max-width: 640px; }
        .note { margin-top: 24px; font-size: 12px; }
      </style></head><body>
      <h1>Statement Desk — tax summary</h1>
      <p>${escapeHtml(bounds)} · ${summary.count} transactions · generated on this computer</p>
      <div class="grid">
        <div>Business income<br><strong>${escapeHtml(formatCents(summary.businessIncomeCents))}</strong></div>
        <div>Deductible expenses<br><strong>${escapeHtml(formatCents(summary.deductibleExpenseCents))}</strong></div>
        <div>Net<br><strong>${escapeHtml(formatCents(summary.netProfitCents))}</strong></div>
        <div>Unspecified rows<br><strong>${summary.unspecifiedCount}</strong></div>
      </div>
      <h2>By tax line</h2>
      <table><thead><tr><th>Form</th><th>Line</th><th>Name</th><th>Rows</th><th>Total</th></tr></thead>
      <tbody>${lineRows || `<tr><td colspan="5">No business lines in this range.</td></tr>`}</tbody></table>
      <p class="note">Personal income ${escapeHtml(formatCents(summary.personalIncomeCents))} · personal expenses ${escapeHtml(formatCents(summary.personalExpenseCents))} · excluded ${escapeHtml(formatCents(summary.excludedCents))}. Not tax advice — confirm with your preparer before filing.</p>
      </body></html>`;
    const frame = document.createElement("iframe");
    frame.setAttribute("title", "Tax summary print");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (!doc) {
      frame.remove();
      setMessage("Printing is not available in this browser. Download the PDF instead.");
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => frame.remove(), 1000);
  }

  return (
    <div className={s.page}>
      <header className={s.header}>
        <p className={s.muted}>
          Schedule C style totals for the dates you choose. Unspecified rows are not deducted.
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={downloadCsv} disabled={summary.count === 0}>
            Download tax CSV
          </button>
          <button type="button" className={styles.btn} onClick={downloadPdf} disabled={summary.count === 0}>
            Download PDF
          </button>
          <button type="button" className={styles.btn} onClick={printSummary} disabled={summary.count === 0}>
            Print summary
          </button>
          <button type="button" className={styles.btn} onClick={() => void downloadWorkbook()} disabled={busy}>
            {yearWorkbookFilename(year)}
          </button>
        </div>
      </header>

      <div className={s.main}>
        <section className={s.card} aria-label="Tax year">
          <h3>Period</h3>
          <div className={styles.period}>
            <label>
              Tax year
              <select
                value={custom ? "custom" : String(year)}
                onChange={(e) => {
                  if (e.target.value === "custom") setCustom(true);
                  else {
                    setCustom(false);
                    setYear(Number(e.target.value));
                  }
                }}
                aria-label="Tax year"
              >
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
                <option value="custom">Custom range</option>
              </select>
            </label>
            {custom && (
              <>
                <label>
                  From
                  <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </label>
                <label>
                  To
                  <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </label>
              </>
            )}
          </div>
          <div className={styles.stats}>
            <Stat label="Business income" value={formatCents(summary.businessIncomeCents)} />
            <Stat label="Deductible expenses" value={formatCents(summary.deductibleExpenseCents)} />
            <Stat label="Net" value={formatCents(summary.netProfitCents)} />
            <Stat label="Needs review" value={String(summary.needsReviewCount)} />
            <Stat label="Unspecified" value={`${summary.unspecifiedCount} · in ${formatCents(summary.unspecifiedInCents)} · out ${formatCents(summary.unspecifiedOutCents)}`} />
            <Stat label="Unmapped" value={String(summary.unmappedCount)} />
          </div>
          <p className={styles.note}>
            The Excel file always contains every month imported so far for {year}, on one Monthly sheet, one Annual sheet, and one Transactions sheet.
          </p>
          {summary.rangeError && <p className={styles.warn} role="alert">{summary.rangeError}</p>}
          {summary.unspecifiedCount > 0 && (
            <p className={styles.warn} role="status">
              {summary.unspecifiedCount} row{summary.unspecifiedCount === 1 ? "" : "s"} ({formatCents(summary.unspecifiedCents)}) have no personal or business mark. They are left out of the net figure until you classify them.
            </p>
          )}
          {message && <p className={styles.note} role="status">{message}</p>}
        </section>

        <section className={`${s.card} ${s.grow}`} aria-label="Tax lines">
          <h3>Totals by tax line</h3>
          {summary.lines.length === 0 ? (
            <div className={s.empty}>
              <strong>No business lines in this period</strong>
              <p className={s.muted}>Import a statement, categorize it, and mark rows business or personal. Transfers and personal spending stay off Schedule C.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Form</th>
                    <th>Line</th>
                    <th>Name</th>
                    <th className={styles.num}>Rows</th>
                    <th className={styles.num}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.lines.map((line) => (
                    <tr key={line.id}>
                      <td>{line.form}</td>
                      <td>{line.line}</td>
                      <td>{presentTaxLine(line).label}</td>
                      <td className={styles.num}>{line.count}</td>
                      <td className={styles.num}>{formatCents(presentTaxLine(line).cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <aside className={s.side}>
        <section className={`${s.card} ${s.grow}`} aria-label="Unspecified rows">
          <h3>Needs a personal / business mark</h3>
          {unspecified.length === 0 ? (
            <p className={s.muted}>Every row in this period is personal, business, or excluded.</p>
          ) : (
            <ul className={styles.queue}>
              {unspecified.map((row) => (
                <li key={row.transaction.id}>
                  <div>
                    <strong>{row.transaction.description || "(blank)"}</strong>
                    <span>{row.transaction.date} · {row.categoryName} · {formatCents(amountCentsOf(row.transaction))}</span>
                  </div>
                  <div className={styles.rowActions}>
                    <button type="button" disabled={busy} onClick={() => void mark(row.transaction, "business")}>Business…</button>
                    <button type="button" disabled={busy} onClick={() => void mark(row.transaction, "personal")}>Personal</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {pendingBiz && (
            <div className={styles.queue}>
              <p>Tax line for {pendingBiz.description || "this row"}</p>
              <select aria-label="Tax line for business" value={lineChoice} onChange={(e) => setLineChoice(e.target.value)}>
                <option value="">Choose a tax line</option>
                {TAX_LINES.filter((line) => line.id !== "unmapped").map((line) => (
                  <option key={line.id} value={line.id}>{line.form} {line.line} — {line.label}</option>
                ))}
              </select>
              <div className={styles.rowActions}>
                <button type="button" disabled={busy || !lineChoice} onClick={() => void confirmBusiness()}>Save business</button>
                <button type="button" onClick={() => setPendingBiz(null)}>Cancel</button>
              </div>
            </div>
          )}
        </section>
        <section className={s.card}>
          <h3>How this is counted</h3>
          <ol className={s.steps}>
            <li>Business income and deductible expenses use the category’s tax line.</li>
            <li>Personal rows, transfers, and non-deductible lines stay out of the net.</li>
            <li>A row with no mark is listed here and is not deducted.</li>
            <li>The CSV and PDF are built in this browser. Not tax advice.</li>
          </ol>
        </section>
      </aside>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.stat}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
