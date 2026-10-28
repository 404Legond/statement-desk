import { centsToNumber, parseMoneyToken, type Cents } from "../money";
import type { TextCandidate } from "./candidates";
import { detectDateOrder, parseDateToken, type DateOrder } from "./dates";
import { detectSignConvention, inferType, type SignConvention } from "./direction";

export type CsvIssue = { line: number; message: string };

export type AmountMode =
  | { kind: "signed"; convention: SignConvention }
  | { kind: "columns" }
  | { kind: "type" }
  | { kind: "magnitude" };

export type CsvImportResult = {
  candidates: TextCandidate[];
  errors: CsvIssue[];
  warnings: string[];
  /** How debit vs credit was decided. Null when nothing was parsed. */
  amountMode: AmountMode | null;
  dateOrder: DateOrder;
  openingCents: Cents | null;
  closingCents: Cents | null;
};

const DATE_HEADERS = new Set([
  "date", "transaction date", "posted date", "posting date", "post date", "trans date", "processed date",
]);
const DESC_HEADERS = new Set([
  "description", "memo", "payee", "name", "narrative", "transaction description", "merchant", "details",
]);
const AMOUNT_HEADERS = new Set(["amount", "amt", "transaction amount", "value"]);
const DEBIT_HEADERS = new Set(["debit", "debits", "withdrawal", "withdrawals", "money out", "debit amount"]);
const CREDIT_HEADERS = new Set(["credit", "credits", "deposit", "deposits", "money in", "credit amount"]);
const TYPE_HEADERS = new Set(["type", "transaction type", "dr/cr", "dr cr"]);
const BALANCE_HEADERS = new Set(["balance", "running balance", "running bal.", "running bal", "ledger balance"]);

function normHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[_./]+/g, " ").replace(/\s+/g, " ");
}

function detectDelimiter(headerLine: string): string {
  const commas = (headerLine.match(/,/g) ?? []).length;
  const semis = (headerLine.match(/;/g) ?? []).length;
  const tabs = (headerLine.match(/\t/g) ?? []).length;
  if (tabs > commas && tabs >= semis) return "\t";
  if (semis > commas) return ";";
  return ",";
}

/** RFC-style splitter. Unclosed quotes return an error instead of a partial row. */
export function parseDelimited(text: string, delimiter: string): { rows: string[][]; error?: string } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const s = text.replace(/^\uFEFF/, "");
  const fail = (message: string) => ({ rows, error: message });

  while (i < s.length) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = "";
      i += 1;
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  if (inQuotes) return fail("A quoted field was never closed. Check for a missing \" and try again.");
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return { rows };
}

type Cols = {
  date: number;
  description: number;
  amount: number;
  debit: number;
  credit: number;
  type: number;
  balance: number;
  details: number;
};

function findHeader(rows: string[][]): { index: number; cols: Cols } | null {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const cells = rows[i].map(normHeader);
    const date = cells.findIndex((c) => DATE_HEADERS.has(c));
    const description = cells.findIndex((c) => DESC_HEADERS.has(c) && c !== "details");
    const details = cells.findIndex((c) => c === "details");
    const amount = cells.findIndex((c) => AMOUNT_HEADERS.has(c));
    const debit = cells.findIndex((c) => DEBIT_HEADERS.has(c));
    const credit = cells.findIndex((c) => CREDIT_HEADERS.has(c));
    const type = cells.findIndex((c) => TYPE_HEADERS.has(c));
    const balance = cells.findIndex((c) => BALANCE_HEADERS.has(c));
    const hasMoney = amount >= 0 || debit >= 0 || credit >= 0;
    const hasDesc = description >= 0 || details >= 0;
    if (date >= 0 && hasMoney && hasDesc) {
      return {
        index: i,
        cols: {
          date,
          description: description >= 0 ? description : details,
          amount,
          debit,
          credit,
          type,
          balance,
          details,
        },
      };
    }
  }
  return null;
}

function cell(row: string[], index: number): string {
  if (index < 0 || index >= row.length) return "";
  return row[index] ?? "";
}

const OPEN_RE = /\b(opening|beginning|starting)\s+balance\b/i;
const CLOSE_RE = /\b(closing|ending)\s+balance\b/i;

function balanceKind(description: string): "opening" | "closing" | null {
  if (OPEN_RE.test(description)) return "opening";
  if (CLOSE_RE.test(description)) return "closing";
  return null;
}

function typeFromLabel(raw: string): "income" | "expenditure" | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/^(credit|cr|deposit|deposits|income|in)$/.test(s)) return "income";
  if (/^(debit|dr|withdrawal|withdrawals|expense|spend|out)$/.test(s)) return "expenditure";
  if (s.includes("credit") && !s.includes("debit")) return "income";
  if (s.includes("debit") || s.includes("withdrawal")) return "expenditure";
  return null;
}

export function parseBankCsv(text: string): CsvImportResult {
  const warnings: string[] = [];
  const errors: CsvIssue[] = [];
  const empty: CsvImportResult = {
    candidates: [],
    errors,
    warnings,
    amountMode: null,
    dateOrder: "mdy",
    openingCents: null,
    closingCents: null,
  };

  if (!text || !text.trim()) {
    errors.push({ line: 1, message: "That file is empty." });
    return empty;
  }

  const firstLine = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  const delimiter = detectDelimiter(firstLine);
  const parsed = parseDelimited(text, delimiter);
  if (parsed.error) {
    errors.push({ line: 1, message: parsed.error });
    return empty;
  }
  if (parsed.rows.length === 0) {
    errors.push({ line: 1, message: "No rows found. Export a transaction CSV from your bank and try again." });
    return empty;
  }

  const header = findHeader(parsed.rows);
  if (!header) {
    errors.push({
      line: 1,
      message:
        "No Date column together with Amount or Debit/Credit. Statement Desk needs a header row such as Date, Description, Amount — or Date, Description, Debit, Credit.",
    });
    return empty;
  }

  const { cols } = header;
  let openingCents: Cents | null = null;
  let closingCents: Cents | null = null;
  for (const row of parsed.rows.slice(0, header.index)) {
    const joined = row.join(" ");
    const kind = balanceKind(joined);
    if (!kind) continue;
    for (const c of row) {
      const token = parseMoneyToken(c);
      if (!token || token.cents === 0) continue;
      if (kind === "opening") openingCents = Math.abs(token.cents);
      else closingCents = Math.abs(token.cents);
    }
  }

  const dataRows = parsed.rows.slice(header.index + 1);
  const dateSamples = dataRows.map((r) => cell(r, cols.date)).filter(Boolean);
  const detected = detectDateOrder(dateSamples);
  if (detected.conflict) {
    warnings.push("Dates in this file mix month-first and day-first order. Ambiguous dates were read as month/day/year. Check the review dates.");
  }

  type Draft = {
    line: number;
    date: string;
    description: string;
    signedCents: Cents;
    suffix: "cr" | "dr" | null;
    columnType: "income" | "expenditure" | null;
    labelType: "income" | "expenditure" | null;
  };

  const drafts: Draft[] = [];
  let skippedZero = 0;

  dataRows.forEach((row, offset) => {
    const line = header.index + offset + 2;
    const description = cell(row, cols.description).trim() || cell(row, cols.details).trim();
    const dateRaw = cell(row, cols.date).trim();
    const kind = balanceKind(description);
    if (kind) {
      const token = parseMoneyToken(cell(row, cols.amount >= 0 ? cols.amount : cols.balance));
      const cents = token ? Math.abs(token.cents) : null;
      if (cents !== null) {
        if (kind === "opening") openingCents = cents;
        else closingCents = cents;
      }
      return;
    }
    if (!dateRaw && !description) return;

    const date = dateRaw ? parseDateToken(dateRaw, detected.order) : null;
    if (!date) {
      errors.push({
        line,
        message: dateRaw
          ? `Could not read the date “${dateRaw}”. Use a real calendar date (YYYY-MM-DD or MM/DD/YYYY).`
          : "Missing a date.",
      });
      return;
    }
    if (!description) {
      errors.push({ line, message: "Missing a description." });
      return;
    }

    const debitTok = cols.debit >= 0 ? parseMoneyToken(cell(row, cols.debit)) : null;
    const creditTok = cols.credit >= 0 ? parseMoneyToken(cell(row, cols.credit)) : null;
    const amountTok = cols.amount >= 0 ? parseMoneyToken(cell(row, cols.amount)) : null;
    const labelType = typeFromLabel(cell(row, cols.type)) ?? typeFromLabel(cell(row, cols.details));

    let signedCents: Cents | null = null;
    let suffix: "cr" | "dr" | null = null;
    let columnType: "income" | "expenditure" | null = null;

    const debitCents = debitTok ? Math.abs(debitTok.cents) : 0;
    const creditCents = creditTok ? Math.abs(creditTok.cents) : 0;
    if (cols.debit >= 0 || cols.credit >= 0) {
      if (debitCents > 0 && creditCents > 0) {
        errors.push({ line, message: "Both Debit and Credit are filled. Split the row or clear one column." });
        return;
      }
      if (debitCents > 0) {
        signedCents = debitCents;
        columnType = "expenditure";
      } else if (creditCents > 0) {
        signedCents = creditCents;
        columnType = "income";
      } else if (amountTok && amountTok.cents !== 0) {
        signedCents = amountTok.cents;
        suffix = amountTok.suffix;
      }
    } else if (amountTok) {
      signedCents = amountTok.cents;
      suffix = amountTok.suffix;
    }

    if (signedCents === null) {
      errors.push({ line, message: "Missing an amount." });
      return;
    }
    if (signedCents === 0) {
      skippedZero += 1;
      return;
    }

    drafts.push({ line, date, description: description.slice(0, 160), signedCents, suffix, columnType, labelType });
  });

  if (skippedZero > 0) {
    warnings.push(`Skipped ${skippedZero} zero-amount row${skippedZero === 1 ? "" : "s"}.`);
  }

  const useColumns = drafts.some((d) => d.columnType);
  const useType = !useColumns && drafts.some((d) => d.labelType);
  const anyNegative = drafts.some((d) => d.signedCents < 0);
  let convention: SignConvention = "debit-negative";
  let amountMode: AmountMode | null = null;
  if (drafts.length) {
    if (useColumns) amountMode = { kind: "columns" };
    else if (useType) amountMode = { kind: "type" };
    else if (!anyNegative) amountMode = { kind: "magnitude" };
    else {
      convention = detectSignConvention(drafts.map((d) => ({ description: d.description, signedCents: d.signedCents })));
      amountMode = { kind: "signed", convention };
    }
  }

  const candidates: TextCandidate[] = drafts.map((d, i) => {
    let type: TextCandidate["type"];
    if (d.columnType) type = d.columnType;
    else if (useType && d.labelType) type = d.labelType;
    else if (amountMode?.kind === "magnitude") {
      type = inferType({ description: d.description, signedCents: d.signedCents, suffix: d.suffix, mode: "magnitude" });
    } else {
      type = inferType({
        description: d.description,
        signedCents: d.signedCents,
        suffix: d.suffix,
        mode: "signed",
        convention,
      });
    }
    const cents = Math.abs(d.signedCents);
    return {
      key: `csv-${d.line}-${i}`,
      date: d.date,
      description: d.description,
      amount: centsToNumber(cents),
      amountCents: cents,
      type,
      confidence: d.description.length >= 3 ? "medium" : "low",
      keep: true,
    };
  });

  if (candidates.length === 0 && errors.length === 0) {
    errors.push({ line: 1, message: "The header was recognized, but no transaction rows had both a date and an amount." });
  }

  return {
    candidates,
    errors,
    warnings,
    amountMode,
    dateOrder: detected.order,
    openingCents,
    closingCents,
  };
}

export function conventionLabel(mode: AmountMode | null): string {
  if (!mode) return "No amount column detected";
  switch (mode.kind) {
    case "columns":
      return "Debit and credit columns — debit is spend, credit is income";
    case "type":
      return "Type column — Debit/DR is spend, Credit/CR is income";
    case "signed":
      return mode.convention === "debit-negative"
        ? "Signed amounts — negative is spend (checking / QuickBooks)"
        : "Signed amounts — negative is income (typical credit-card file)";
    case "magnitude":
      return "Unsigned amounts — treated as spend unless the description is income (payroll, deposit, refund)";
    default: {
      const _never: never = mode;
      return _never;
    }
  }
}
