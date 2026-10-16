import { useCallback, useMemo, useState } from "react";
import type { Transaction } from "../types";
import s from "../styles/PanelPage.module.css";
import {
  buildCsv,
  buildJson,
  downloadTextFile,
  exportFilename,
  loadRecentExports,
  recordRecentExport,
  type RecentExport,
} from "./format";

type FormatId = "csv" | "xlsx" | "pdf" | "json" | "qb";

type FormatDef = {
  id: FormatId;
  label: string;
  hint: string;
  ready: boolean;
  comingSoon?: boolean;
};

const FORMATS: FormatDef[] = [
  { id: "csv", label: "CSV", hint: "Plain rows for any spreadsheet", ready: true },
  { id: "xlsx", label: "XLSX", hint: "Excel-compatible workbook", ready: false, comingSoon: true },
  { id: "pdf", label: "PDF summary", hint: "Printable totals by category", ready: false, comingSoon: true },
  { id: "json", label: "JSON backup", hint: "Full local data snapshot", ready: true },
  { id: "qb", label: "QuickBooks CSV", hint: "Bank-feed import layout", ready: false, comingSoon: true },
];

type Props = {
  transactions: Transaction[];
};

function formatRecentTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/** Export — CSV/JSON downloads are generated in-browser from IndexedDB rows. */
export function ExportPanel({ transactions }: Props) {
  const canExport = transactions.length > 0;
  const [recent, setRecent] = useState<RecentExport[]>(() => loadRecentExports());

  const reviewLeft = useMemo(
    () => transactions.filter((t) => t.needsReview).length,
    [transactions],
  );

  const runDownload = useCallback(
    (id: "csv" | "json") => {
      if (!canExport) return;
      const name = exportFilename(id);
      if (id === "csv") {
        downloadTextFile(buildCsv(transactions), name, "text/csv;charset=utf-8");
      } else {
        downloadTextFile(
          buildJson(transactions),
          name,
          "application/json;charset=utf-8",
        );
      }
      setRecent(recordRecentExport(name));
    },
    [canExport, transactions],
  );

  return (
    <div className={s.page}>
      <header className={s.header}>
        <div>
          <h2>Export</h2>
          <p>Downloads are generated in your browser. Nothing is uploaded.</p>
        </div>
        {canExport && (
          <p className={s.muted} style={{ margin: 0 }}>
            {transactions.length} row{transactions.length === 1 ? "" : "s"}
            {reviewLeft > 0 ? ` · ${reviewLeft} still need review` : ""}
          </p>
        )}
      </header>
      <div className={s.main}>
        <section className={s.card} aria-label="Formats">
          <h3>Formats</h3>
          <ul className={s.rows}>
            {FORMATS.map((f) => {
              const enabled = f.ready && canExport;
              const reason = !f.ready
                ? "Coming soon"
                : !canExport
                  ? "Add transactions first"
                  : undefined;
              return (
                <li key={f.id} className={s.row}>
                  <b>{f.label}</b>
                  <span>{f.hint}</span>
                  <button
                    type="button"
                    disabled={!enabled}
                    title={reason}
                    aria-label={
                      enabled
                        ? `Download ${f.label}`
                        : `${f.label}: ${reason}`
                    }
                    onClick={() => {
                      if (f.id === "csv" || f.id === "json") runDownload(f.id);
                    }}
                  >
                    {f.comingSoon && !f.ready ? "Coming soon" : "Download"}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section className={`${s.card} ${s.grow}`} aria-label="Export history">
          <h3>Recent exports</h3>
          {recent.length === 0 ? (
            <div className={s.empty}>
              <strong>
                {canExport ? "No downloads yet this session" : "Nothing to export yet"}
              </strong>
              <p className={s.muted}>
                {canExport
                  ? "Pick CSV or JSON above — files stay on this device."
                  : "Import a statement and review transactions — exports unlock once the ledger has rows."}
              </p>
            </div>
          ) : (
            <ul className={s.history} aria-label="Recent download list">
              {recent.map((e) => (
                <li key={`${e.name}-${e.at}`}>
                  <b>{e.name}</b>
                  <span>{formatRecentTime(e.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <aside className={s.side}>
        <section className={`${s.card} ${s.grow}`} aria-label="Before you export">
          <h3>Before you export</h3>
          <ol className={s.steps}>
            <li>Import statements for the period.</li>
            <li>Clear everything in For review.</li>
            <li>Pick a format and download.</li>
          </ol>
        </section>
        <section className={s.card} aria-label="CLI">
          <h3>Command line</h3>
          <pre className={s.cli}>{`statement-desk export --format csv --out ./ledger.csv`}</pre>
        </section>
      </aside>
    </div>
  );
}
