import { DEFAULT_CATEGORIES } from "../categories/defaults";
import type { Transaction } from "../types";
import {
  BUILTIN_TAX_LINES,
  expenseLineIds,
  resolveTaxLineId,
} from "../reports/taxLines";
import { buildXlsxWorkbook, type CellInput, type SheetSpec, type XlsxStyle } from "./xlsxZip";

export type ExportFormat = "csv" | "xlsx" | "pdf" | "json" | "qb-csv";

const HEADERS = ["Date", "Description", "Amount", "Type", "Category", "Account", "Needs review"] as const;

const CATEGORY_LABELS = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c.name]));

function sorted(txns: Transaction[]): Transaction[] {
  return [...txns].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function csvEscape(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

/** Prefer the human label (Vehicle / business mileage) over the slug id. */
export function categoryLabel(categoryId: string | undefined | null): string {
  const raw = (categoryId ?? "").trim();
  if (!raw) return "";
  return CATEGORY_LABELS.get(raw) ?? raw;
}

function row(t: Transaction): string[] {
  return [
    t.date,
    t.description,
    t.amount.toFixed(2),
    t.type,
    categoryLabel(t.category),
    t.account ?? "",
    t.needsReview ? "yes" : "no",
  ];
}

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Roll spend into tax I&E lines — Vehicle, Advertising, Insurance, Phone, … */
export function spendByTaxCategory(txns: Transaction[]): { id: string; label: string; amount: number }[] {
  const spendRows = txns.filter((t) => t.type === "expenditure");
  const byLine = new Map<string, number>();
  for (const t of spendRows) {
    const lineId = resolveTaxLineId(t, CATEGORY_LABELS);
    byLine.set(lineId, (byLine.get(lineId) ?? 0) + t.amount);
  }
  const expenseIds = expenseLineIds(BUILTIN_TAX_LINES);
  const out: { id: string; label: string; amount: number }[] = [];
  for (const id of expenseIds) {
    const label = BUILTIN_TAX_LINES.find((l) => l.id === id)?.label ?? id;
    out.push({ id, label, amount: byLine.get(id) ?? 0 });
  }
  for (const [id, amount] of byLine) {
    if (expenseIds.includes(id)) continue;
    const label =
      BUILTIN_TAX_LINES.find((l) => l.id === id)?.label ?? (categoryLabel(id) || id);
    out.push({ id, label, amount });
  }
  return out;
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

function ledgerCategorySummarySheet(txns: Transaction[]): SheetSpec {
  const list = sorted(txns);
  const income = list.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const categories = spendByTaxCategory(list);
  const spend = categories.reduce((s, c) => s + c.amount, 0);
  const cell = (v: string | number | null, s?: XlsxStyle): CellInput => (s ? { v, s } : v);

  const rows: CellInput[][] = [
    [cell("Ledger summary by category", "title"), cell(null, "title"), cell(null, "title")],
    [
      cell("Line items for Vehicle, Advertising, Insurance, Phone, etc. — then totals.", "meta"),
      cell(null, "meta"),
      cell(null, "meta"),
    ],
    [null, null, null],
    [cell("Category", "colHeader"), cell("Amount", "colHeader"), cell("Notes", "colHeader")],
    [cell("INCOME", "section"), cell(null, "section"), cell(null, "section")],
    [cell("Income", "labelIndent"), cell(money(income), "money"), cell("", "note")],
    [cell("Total income", "totalLabel"), cell(money(income), "moneyTotal"), cell("", "totalLabel")],
    [null, null, null],
    [cell("EXPENSES", "section"), cell(null, "section"), cell(null, "section")],
  ];

  for (const c of categories) {
    rows.push([
      cell(c.label, "labelIndent"),
      cell(money(c.amount), "money"),
      cell("", "note"),
    ]);
  }
  rows.push(
    [cell("Total expenses", "totalLabel"), cell(money(spend), "moneyTotal"), cell("", "totalLabel")],
    [null, null, null],
    [
      cell("Income minus expenses", "netLabel"),
      cell(money(income - spend), "moneyNet"),
      cell("", "netLabel"),
    ],
    [null, null, null],
    [cell(`${list.length} transaction${list.length === 1 ? "" : "s"} · Generated by Statement Desk`, "footer")],
  );

  return {
    name: "By category",
    rows,
    cols: [42, 16, 14],
    merges: ["A1:C1", "A2:C2"],
  };
}

/** Editable Excel workbook: category line-item summary + full Ledger. */
export function toXlsx(txns: Transaction[]): Uint8Array {
  const ledgerRows: CellInput[][] = [
    HEADERS.map((h) => ({ v: h, s: "colHeader" as const })),
    ...sorted(txns).map((t) => [
      t.date,
      t.description,
      money(t.amount),
      t.type === "income" ? "Income" : "Spend",
      categoryLabel(t.category),
      t.account ?? "",
      t.needsReview ? "yes" : "no",
    ]),
  ];
  return buildXlsxWorkbook([
    ledgerCategorySummarySheet(txns),
    {
      name: "Ledger",
      rows: ledgerRows,
      cols: [12, 36, 12, 10, 28, 14, 12],
    },
  ]);
}

/**
 * Plain-text body for the PDF summary (exported for tests).
 * Spend is broken out by tax I&E lines (Vehicle, Advertising, …) before any total.
 */
export function buildPdfSummaryLines(
  txns: Transaction[],
  exportedAt = new Date().toISOString().slice(0, 10),
): string[] {
  const list = sorted(txns);
  const incomeRows = list.filter((t) => t.type === "income");
  const spendRows = list.filter((t) => t.type === "expenditure");
  const income = incomeRows.reduce((s, t) => s + t.amount, 0);
  const spend = spendRows.reduce((s, t) => s + t.amount, 0);

  const byLine = new Map<string, number>();
  for (const t of spendRows) {
    const lineId = resolveTaxLineId(t);
    byLine.set(lineId, (byLine.get(lineId) ?? 0) + t.amount);
  }

  const expenseIds = expenseLineIds(BUILTIN_TAX_LINES);
  const lines: string[] = [
    "Statement Desk — Summary",
    `Exported: ${exportedAt}`,
    `Income: ${income.toFixed(2)}`,
    "",
    "Expenditures by category",
  ];
  for (const id of expenseIds) {
    const label = BUILTIN_TAX_LINES.find((l) => l.id === id)?.label ?? id;
    const amount = byLine.get(id) ?? 0;
    lines.push(`  ${label}: ${amount.toFixed(2)}`);
  }
  // Any unexpected line ids (should be rare) after the guideline list.
  for (const [id, amount] of byLine) {
    if (expenseIds.includes(id)) continue;
    const label = BUILTIN_TAX_LINES.find((l) => l.id === id)?.label ?? id;
    lines.push(`  ${label}: ${amount.toFixed(2)}`);
  }
  lines.push(
    `Expenditures total: ${spend.toFixed(2)}`,
    `Net: ${(income - spend).toFixed(2)}`,
    `Transactions: ${list.length}`,
    "",
  );
  // Leave room for the category block on a single PDF page (~48 lines).
  const txnBudget = Math.max(0, 48 - lines.length - 1);
  const shown = list.slice(0, txnBudget);
  for (const t of shown) {
    const cat = categoryLabel(t.category) || "—";
    const sign = t.type === "income" ? "+" : "-";
    lines.push(
      `${t.date}  ${sign}${t.amount.toFixed(2).padStart(10)}  [${cat.slice(0, 22)}]  ${t.description.slice(0, 36)}`,
    );
  }
  if (list.length > shown.length) {
    lines.push(`… and ${list.length - shown.length} more (use CSV/XLSX for full ledger)`);
  }
  return lines;
}

/** Text PDF summary: category line items, then totals, then transactions. */
export function toPdfSummary(txns: Transaction[]): Uint8Array {
  const lines = buildPdfSummaryLines(txns);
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
