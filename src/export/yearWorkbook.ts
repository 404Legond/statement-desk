import ExcelJS from "exceljs";
import { calendarDate } from "../import/dates";
import { amountCentsOf, formatCents } from "../money";
import { buildTaxSummary, classifyTransaction, flowOf, presentTaxLine } from "../tax/summary";
import { categoryTaxLineId, taxLineById } from "../tax/lines";
import type { Category, Transaction } from "../types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const CURRENCY = '"$"#,##0.00';

export function yearWorkbookFilename(year: number): string {
  return `Statement Desk ${year}.xlsx`;
}

function inYear(tx: Transaction, year: number): boolean {
  return calendarDate(tx.date).startsWith(`${year}-`);
}

function monthIndex(tx: Transaction): number {
  return Number(calendarDate(tx.date).slice(5, 7)) - 1;
}

function centsNumber(cents: number): number {
  return Number(formatCents(cents, { symbol: false, grouping: false }));
}

function writeMoney(cell: ExcelJS.Cell, cents: number) {
  cell.value = centsNumber(cents);
  cell.numFmt = CURRENCY;
}

function categoryLabel(tx: Transaction, cats: readonly Category[]): string {
  const cat = cats.find((c) => c.id === tx.category) ?? cats.find((c) => c.name.toLowerCase() === tx.category.toLowerCase());
  return cat?.name ?? (tx.category || "Uncategorized");
}

/**
 * One workbook for the whole tax year. Re-exporting after another month
 * includes every month imported so far.
 */
export async function buildYearWorkbook(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  year: number,
): Promise<Uint8Array> {
  const rows = transactions.filter((tx) => inYear(tx, year));
  const summary = buildTaxSummary(rows, categories, { year });
  const wb = new ExcelJS.Workbook();
  wb.creator = "Statement Desk";
  wb.created = new Date();

  const monthly = wb.addWorksheet("Monthly");
  monthly.addRow([`Statement Desk ${year}`]);
  monthly.addRow(["This workbook includes every month imported so far for this year. Exporting again replaces the file."]);
  monthly.addRow([]);
  monthly.addRow(["", ...MONTHS, "Total"]);

  const incomeKeys = new Map<string, number[]>();
  const spendKeys = new Map<string, number[]>();
  const bucket = (map: Map<string, number[]>, label: string, month: number, cents: number) => {
    const arr = map.get(label) ?? Array.from({ length: 12 }, () => 0);
    arr[month] = (arr[month] ?? 0) + cents;
    map.set(label, arr);
  };
  for (const tx of rows) {
    const month = monthIndex(tx);
    if (month < 0 || month > 11) continue;
    const flow = flowOf(tx);
    const label = categoryLabel(tx, categories);
    if (flow.inn) bucket(incomeKeys, label, month, flow.inn);
    if (flow.out) bucket(spendKeys, label, month, flow.out);
  }

  const writeSection = (title: string, map: Map<string, number[]>) => {
    monthly.addRow([title]);
    const totals = Array.from({ length: 12 }, () => 0);
    for (const [label, months] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const row = monthly.addRow([label]);
      let total = 0;
      months.forEach((cents, index) => {
        writeMoney(row.getCell(index + 2), cents);
        totals[index] = (totals[index] ?? 0) + cents;
        total += cents;
      });
      writeMoney(row.getCell(14), total);
    }
    const totalRow = monthly.addRow([`Total ${title.toLowerCase()}`]);
    let grand = 0;
    totals.forEach((cents, index) => {
      writeMoney(totalRow.getCell(index + 2), cents);
      grand += cents;
    });
    writeMoney(totalRow.getCell(14), grand);
    return totals;
  };

  const incomeTotals = writeSection("Income", incomeKeys);
  const spendTotals = writeSection("Expenses", spendKeys);
  const netRow = monthly.addRow(["Net"]);
  let netGrand = 0;
  for (let index = 0; index < 12; index++) {
    const net = (incomeTotals[index] ?? 0) - (spendTotals[index] ?? 0);
    writeMoney(netRow.getCell(index + 2), net);
    netGrand += net;
  }
  writeMoney(netRow.getCell(14), netGrand);
  monthly.getColumn(1).width = 28;

  const annual = wb.addWorksheet("Annual");
  annual.addRow([`Statement Desk ${year} annual summary`]);
  annual.addRow(["Totals match the Taxes screen for this year, to the cent."]);
  annual.addRow([]);
  annual.addRow(["Tax line", "Form", "Line", "Total"]);
  for (const line of summary.lines) {
    const shown = presentTaxLine(line);
    const row = annual.addRow([shown.label, line.form, line.line]);
    writeMoney(row.getCell(4), shown.cents);
  }
  annual.addRow([]);
  const figures: [string, number][] = [
    ["Business income", summary.businessIncomeCents],
    ["Deductible expenses", summary.deductibleExpenseCents],
    ["Net", summary.netProfitCents],
    ["Personal in", summary.personalIncomeCents],
    ["Personal out", summary.personalExpenseCents],
    ["Unspecified in", summary.unspecifiedInCents],
    ["Unspecified out", summary.unspecifiedOutCents],
    ["Excluded in", summary.excludedInCents],
    ["Excluded out", summary.excludedOutCents],
  ];
  for (const [label, cents] of figures) {
    const row = annual.addRow([label]);
    writeMoney(row.getCell(2), cents);
  }
  annual.addRow(["Unspecified count", summary.unspecifiedCount]);
  annual.getColumn(1).width = 36;

  const ledger = wb.addWorksheet("Transactions");
  ledger.addRow(["Date", "Month", "Description", "Amount", "Type", "Category", "Tax line", "Business or personal", "Account"]);
  const classified = new Map(summary.rows.map((row) => [row.transaction.id, row]));
  for (const tx of [...rows].sort((a, b) => calendarDate(a.date).localeCompare(calendarDate(b.date)) || a.id.localeCompare(b.id))) {
    const cat = categories.find((c) => c.id === tx.category);
    const lineId = tx.taxLine || categoryTaxLineId(cat);
    const line = taxLineById(lineId);
    const raw = flowOf(tx);
    const magnitude = Math.abs(raw.inn || raw.out);
    // A legacy negative expenditure is already signed. Show the positive spend, matching the tax amount column.
    const display = tx.type === "expenditure" && amountCentsOf(tx) < 0 ? magnitude : tx.type === "income" ? magnitude : -magnitude;
    const treatment = classified.get(tx.id)?.treatment ?? classifyTransaction(tx, categories).treatment;
    const lineLabel = line.id === "unmapped"
      ? ""
      : `${line.form} ${line.line} ${presentTaxLine({ id: line.id, label: line.label, form: line.form, line: line.line, kind: line.kind, cents: 0, count: 0 }).label}`;
    const row = ledger.addRow([
      calendarDate(tx.date),
      MONTHS[monthIndex(tx)] ?? "",
      tx.description,
      null,
      tx.type,
      categoryLabel(tx, categories),
      lineLabel,
      treatment,
      tx.account ?? "",
    ]);
    writeMoney(row.getCell(4), display);
  }
  ledger.getColumn(3).width = 32;

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}
