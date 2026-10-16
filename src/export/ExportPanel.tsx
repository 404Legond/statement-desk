import s from "../styles/PanelPage.module.css";

const FORMATS = [
  { label: "CSV", hint: "Plain rows for any spreadsheet" },
  { label: "XLSX", hint: "Excel-compatible workbook" },
  { label: "PDF summary", hint: "Printable totals by category" },
  { label: "JSON backup", hint: "Full local data snapshot" },
  { label: "QuickBooks CSV", hint: "Bank-feed import layout" },
] as const;

/** Export — formats land as local downloads only. */
export function ExportPanel() {
  return (
    <div className={s.page}>
      <header className={s.header}>
        <div>
          <h2>Export</h2>
          <p>Downloads are generated in your browser. Nothing is uploaded.</p>
        </div>
      </header>
      <div className={s.main}>
        <section className={s.card} aria-label="Formats">
          <h3>Formats</h3>
          <ul className={s.rows}>
            {FORMATS.map((f) => (
              <li key={f.label} className={s.row}>
                <b>{f.label}</b>
                <span>{f.hint}</span>
                <button type="button" disabled>Download</button>
              </li>
            ))}
          </ul>
        </section>
        <section className={`${s.card} ${s.grow}`} aria-label="Export history">
          <h3>Recent exports</h3>
          <div className={s.empty}>
            <strong>Nothing to export yet</strong>
            <p className={s.muted}>Import a statement and review transactions — exports unlock once the ledger has rows.</p>
          </div>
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
