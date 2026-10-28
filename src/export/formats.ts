import { amountCentsOf, formatCents } from "../money";
import { buildTaxSummary, toTaxCsv } from "../tax/summary";
import type { Category, Transaction } from "../types";

export type ExportFormat = "csv" | "xlsx" | "pdf" | "json" | "qb-csv" | "tax-csv";

const HEADERS = ["Date", "Description", "Amount", "Type", "Category", "Account", "Needs review"] as const;

function sorted(txns: Transaction[]): Transaction[] {
  return [...txns].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function csvEscape(v: string): string {
  let text = v;
  if (/^[=+\-@]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function money(t: Transaction): string {
  return formatCents(amountCentsOf(t), { symbol: false, grouping: false });
}

function row(t: Transaction): string[] {
  return [
    t.date,
    t.description,
    money(t),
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
    const signed = t.type === "income" ? amountCentsOf(t) : -amountCentsOf(t);
    lines.push(
      [t.date, csvEscape(t.description), formatCents(signed, { symbol: false, grouping: false })].join(","),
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

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Minimal Office Open XML .xlsx (one sheet, stored ZIP, no compression). */
export function toXlsx(txns: Transaction[]): Uint8Array {
  const rows = [HEADERS as unknown as string[], ...sorted(txns).map(row)];
  const sheetRows = rows
    .map((cells, r) => {
      const cxml = cells
        .map((val, c) => {
          const ref = colName(c) + (r + 1);
          const isNum = r > 0 && c === 2 && /^-?\d+(\.\d+)?$/.test(val);
          if (isNum) {
            return `<c r="${ref}"><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cxml}</row>`;
    })
    .join("");

  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Ledger" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;

  return zipStore([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rels },
    { name: "xl/workbook.xml", data: workbook },
    { name: "xl/_rels/workbook.xml.rels", data: wbRels },
    { name: "xl/worksheets/sheet1.xml", data: sheet },
  ]);
}

function colName(i: number): string {
  let n = i;
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function u16(n: number): Uint8Array {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, n, true);
  return b;
}
function u32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
}

function zipStore(files: { name: string; data: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.data);
    const crc = crc32(data);
    const local = concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      name,
      data,
    ]);
    const central = concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDir = concat(centrals);
  const end = concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return concat([...locals, centralDir, end]);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Simple text PDF summary: totals + line items. */
export function toPdfSummary(txns: Transaction[]): Uint8Array {
  const list = sorted(txns);
  let income = 0;
  let spend = 0;
  for (const t of list) {
    const cents = amountCentsOf(t);
    if (t.type === "income") income += cents;
    else spend += cents;
  }
  const lines = [
    "Statement Desk — Summary",
    `Exported: ${new Date().toISOString().slice(0, 10)}`,
    `Income: ${formatCents(income)}`,
    `Expenditures: ${formatCents(spend)}`,
    `Net: ${formatCents(income - spend)}`,
    `Transactions: ${list.length}`,
    "",
    ...list.slice(0, 80).map(
      (t) =>
        `${t.date}  ${t.type === "income" ? "+" : "-"}${formatCents(amountCentsOf(t), { symbol: false }).padStart(12)}  ${t.description.slice(0, 48)}`,
    ),
  ];
  if (list.length > 80) lines.push(`… and ${list.length - 80} more`);
  return textToPdf(lines);
}

/** One-page text PDF. Local only; non-ASCII is replaced so the file stays valid. */
export function textToPdf(lines: readonly string[]): Uint8Array {
  const page = lines.slice(0, 48);
  if (lines.length > 48) page.push(`… and ${lines.length - 48} more lines (see the CSV)`);
  const content = page
    .map((line, i) => `BT /F1 10 Tf 40 ${750 - i * 14} Td (${pdfEscape(line)}) Tj ET`)
    .join("\n");
  const contentBytes = new TextEncoder().encode(content);
  const stream = `<< /Length ${contentBytes.length} >>\nstream\n${content}\nendstream\n`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n${stream}endobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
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
  const ascii = s
    .replace(/[—–]/g, "-")
    .replace(/[“”]/g, "\"")
    .replace(/[‘’]/g, "'")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E]/g, "?");
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function asBlobPart(bytes: Uint8Array): BlobPart {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export function buildExport(
  format: ExportFormat,
  txns: Transaction[],
  categories: Category[] = [],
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
    case "tax-csv": {
      const summary = buildTaxSummary(txns, categories);
      return {
        blob: new Blob([toTaxCsv(summary)], { type: "text/csv;charset=utf-8" }),
        filename: `statement-desk-tax-${stamp}.csv`,
      };
    }
    default: {
      const _never: never = format;
      throw new Error(`Unknown export format: ${String(_never)}`);
    }
  }
}
