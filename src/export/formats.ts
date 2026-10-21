import type { Transaction } from "../types";
import { buildXlsxWorkbook } from "./xlsxZip";

export type ExportFormat = "csv" | "xlsx" | "pdf" | "json" | "qb-csv";

const HEADERS = ["Date", "Description", "Amount", "Type", "Category", "Account", "Needs review"] as const;

function sorted(txns: Transaction[]): Transaction[] {
  return [...txns].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function csvEscape(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function row(t: Transaction): string[] {
  return [
    t.date,
    t.description,
    t.amount.toFixed(2),
    t.type,
    t.category,
    t.account ?? "",
    t.needsReview ? "yes" : "no",
  ];
}

/** Flat ledger CSV (UTF-8 with BOM for Excel). */
export function toCsv(txns: Transaction[]): string {
  const lines = [HEADERS.join(",")];
  for (const t of sorted(txns)) lines.push(row(t).map(csvEscape).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/**
 * QuickBooks Online style bank CSV:
 * Date, Description, Amount (income positive, expenditure negative).
 */
export function toQuickBooksCsv(txns: Transaction[]): string {
  const lines = ["Date,Description,Amount"];
  for (const t of sorted(txns)) {
    const signed = t.type === "income" ? t.amount : -t.amount;
    lines.push(
      [t.date, csvEscape(t.description), signed.toFixed(2)].join(","),
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function toJsonBackup(txns: Transaction[]): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      app: "statement-desk",
      transactions: sorted(txns),
    },
    null,
    2,
  );
}

/** Editable Excel workbook — single Ledger sheet. */
export function toXlsx(txns: Transaction[]): Uint8Array {
  const rows: (string | number)[][] = [
    [...HEADERS],
    ...sorted(txns).map((t) => [
      t.date,
      t.description,
      Number(t.amount.toFixed(2)),
      t.type,
      t.category,
      t.account ?? "",
      t.needsReview ? "yes" : "no",
    ]),
  ];
  return buildXlsxWorkbook([{ name: "Ledger", rows }]);
}

/** Simple text PDF summary: totals + line items. */
export function toPdfSummary(txns: Transaction[]): Uint8Array {
  const list = sorted(txns);
  const income = list.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const spend = list.filter((t) => t.type === "expenditure").reduce((s, t) => s + t.amount, 0);
  const lines = [
    "Statement Desk — Summary",
    `Exported: ${new Date().toISOString().slice(0, 10)}`,
    `Income: ${income.toFixed(2)}`,
    `Expenditures: ${spend.toFixed(2)}`,
    `Net: ${(income - spend).toFixed(2)}`,
    `Transactions: ${list.length}`,
    "",
    ...list.slice(0, 80).map(
      (t) =>
        `${t.date}  ${t.type === "income" ? "+" : "-"}${t.amount.toFixed(2).padStart(10)}  ${t.description.slice(0, 48)}`,
    ),
  ];
  if (list.length > 80) lines.push(`… and ${list.length - 80} more`);

  const content = lines
    .map((line, i) => `BT /F1 10 Tf 40 ${750 - i * 14} Td (${pdfEscape(line)}) Tj ET`)
    .join("\n");
  const stream = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  const objects = [
    "1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n",
    "2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n",
    "3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n",
    `4 0 obj${stream}endobj\n`,
    "5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>endobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

function pdfEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function asBlobPart(bytes: Uint8Array): BlobPart {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export function buildExport(
  format: ExportFormat,
  txns: Transaction[],
): { blob: Blob; filename: string } {
  const stamp = new Date().toISOString().slice(0, 10);
  switch (format) {
    case "csv":
      return {
        blob: new Blob([toCsv(txns)], { type: "text/csv;charset=utf-8" }),
        filename: `statement-desk-${stamp}.csv`,
      };
    case "qb-csv":
      return {
        blob: new Blob([toQuickBooksCsv(txns)], {
          type: "text/csv;charset=utf-8",
        }),
        filename: `statement-desk-qb-${stamp}.csv`,
      };
    case "json":
      return {
        blob: new Blob([toJsonBackup(txns)], {
          type: "application/json;charset=utf-8",
        }),
        filename: `statement-desk-backup-${stamp}.json`,
      };
    case "xlsx":
      return {
        blob: new Blob([asBlobPart(toXlsx(txns))], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        filename: `statement-desk-${stamp}.xlsx`,
      };
    case "pdf":
      return {
        blob: new Blob([asBlobPart(toPdfSummary(txns))], { type: "application/pdf" }),
        filename: `statement-desk-summary-${stamp}.pdf`,
      };
  }
}
