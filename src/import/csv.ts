import { centsToNumber, detectDecimalStyle, isNumericAmountText, parseMoneyToken, type Cents, type DecimalStyle } from "../money";
import { importFingerprint, type TextCandidate } from "./candidates";
import { detectDateOrder, parseDateToken, type DateOrder } from "./dates";
import { detectSignConvention, inferType, isCardPayment, type SignConvention } from "./direction";

export type CsvIssue = { line: number; message: string };

export type AmountMode =
  | { kind: "signed"; convention: SignConvention; uncertain: boolean; liability: boolean }
  | { kind: "columns"; liability: boolean }
  | { kind: "type"; uncertain: boolean }
  | { kind: "magnitude" };

export type DirectionLabel = "income" | "expenditure" | "transfer";

export type CsvImportResult = {
  candidates: TextCandidate[];
  errors: CsvIssue[];
  warnings: string[];
  amountMode: AmountMode | null;
  dateOrder: DateOrder;
  /** True when every numeric date is ambiguous (no day > 12) and month-first was assumed. */
  dateOrderAmbiguous: boolean;
  openingCents: Cents | null;
  closingCents: Cents | null;
  /** asset = bank balance; liability = card balance owed. */
  accountKind: "asset" | "liability";
  decimalStyle: DecimalStyle;
};

const DATE_HEADERS = new Set([
  "date", "transaction date", "posted date", "posting date", "post date", "trans date", "processed date",
]);
const DESC_HEADERS = new Set([
  "description", "desc", "memo", "payee", "payee name", "name", "narrative",
  "transaction description", "original description", "merchant", "merchant name",
]);
const AMOUNT_HEADERS = new Set(["amount", "amt", "transaction amount", "value"]);
const DEBIT_HEADERS = new Set(["debit", "debits", "withdrawal", "withdrawals", "money out", "debit amount"]);
const CREDIT_HEADERS = new Set(["credit", "credits", "deposit", "deposits", "money in", "credit amount"]);
const TYPE_HEADERS = new Set(["type", "transaction type", "dr/cr", "dr cr"]);
const BALANCE_HEADERS = new Set(["balance", "running balance", "running bal.", "running bal", "ledger balance"]);

function normHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[_./]+/g, " ").replace(/\s+/g, " ");
}

function countDelim(line: string, delim: string): number {
  let n = 0;
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === delim) n += 1;
  }
  return n;
}

/** Score comma, semicolon, and tab across the first lines so a preamble comma cannot hide a semicolon file. */
export function detectDelimiter(text: string): string {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 25);
  const score = (delim: string) => {
    const counts = lines.map((line) => countDelim(line, delim)).filter((n) => n > 0);
    if (counts.length < 2) return 0;
    return counts.reduce((sum, n) => sum + n, 0) * counts.length;
  };
  const comma = score(",");
  const semi = score(";");
  const tab = score("\t");
  if (semi > comma && semi >= tab) return ";";
  if (tab > comma && tab >= semi) return "\t";
  return ",";
}

/** RFC-style splitter. An unclosed quote reports the line it started on. */
export function parseDelimited(text: string, delimiter: string): { rows: string[][]; error?: string; line?: number } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  let line = 1;
  let quoteLine = 1;
  const s = text.replace(/^\uFEFF/, "");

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
      if (ch === "\n") line += 1;
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      quoteLine = line;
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
      line += 1;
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
  if (inQuotes) {
    return {
      rows,
      line: quoteLine,
      error: `Line ${quoteLine}: a quoted field was never closed. Check for a missing ".`,
    };
  }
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
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cells = rows[i].map(normHeader);
    const date = cells.findIndex((c) => DATE_HEADERS.has(c));
    const description = cells.findIndex((c) => DESC_HEADERS.has(c));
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

function filled(rows: string[][], index: number): string[] {
  if (index < 0) return [];
  return rows.map((row) => cell(row, index).trim()).filter(Boolean);
}

function columnAllAmounts(rows: string[][], index: number): boolean {
  const values = filled(rows, index);
  return values.length > 0 && values.every((value) => isNumericAmountText(value));
}

function columnHasMerchantText(rows: string[][], index: number): boolean {
  return filled(rows, index).some((value) => /[A-Za-z]{2,}/.test(value) && !isNumericAmountText(value));
}

const TEXT_RANK = [
  "payee", "payee name", "merchant", "merchant name", "name", "memo", "narrative",
  "transaction description", "original description", "description", "desc",
  "transaction details", "details", "note", "notes", "address",
];

/**
 * Bank of America checking files put a summary block above `Date,Description,Amount,Running Bal.`
 * A shifted or mislabeled file can leave amounts in the description column. Never keep those.
 */
function rescueDescription(
  rows: string[][],
  headerIndex: number,
  cols: Cols,
): { cols: Cols; warning?: string } {
  const data = rows.slice(headerIndex + 1);
  if (!columnAllAmounts(data, cols.description)) return { cols };
  const headers = rows[headerIndex] ?? [];
  const excluded = new Set(
    [cols.date, cols.debit, cols.credit, cols.balance, cols.type, cols.description].filter((index) => index >= 0),
  );

  if (cols.amount >= 0 && columnHasMerchantText(data, cols.amount) && !columnAllAmounts(data, cols.amount)) {
    return {
      cols: { ...cols, description: cols.amount, amount: cols.description },
      warning: "The Description column contained only amounts and Amount contained names, so those columns were swapped.",
    };
  }

  let best = -1;
  let bestRank = TEXT_RANK.length + 1;
  const width = data.reduce((max, row) => Math.max(max, row.length), headers.length);
  for (let index = 0; index < width; index++) {
    if (excluded.has(index) || index === cols.amount) continue;
    if (!columnHasMerchantText(data, index)) continue;
    const rank = TEXT_RANK.indexOf(normHeader(headers[index] ?? ""));
    const score = rank === -1 ? TEXT_RANK.length : rank;
    if (score < bestRank) {
      bestRank = score;
      best = index;
    }
  }
  if (best < 0) return { cols };
  const label = headers[best]?.trim() || "another text column";
  return {
    cols: { ...cols, description: best },
    warning: `The Description column contained only amounts, so “${label}” was used for merchant names.`,
  };
}

function merchantCell(row: string[], cols: Cols, headers: string[]): string {
  let best = "";
  let bestRank = TEXT_RANK.length + 1;
  for (let index = 0; index < row.length; index++) {
    if (index === cols.date || index === cols.amount || index === cols.debit || index === cols.credit || index === cols.balance) continue;
    const value = cell(row, index).trim();
    if (!/[A-Za-z]{2,}/.test(value) || isNumericAmountText(value)) continue;
    const rank = TEXT_RANK.indexOf(normHeader(headers[index] ?? ""));
    const score = rank === -1 ? TEXT_RANK.length : rank;
    if (score < bestRank || (score === bestRank && value.length > best.length)) {
      bestRank = score;
      best = value;
    }
  }
  return best;
}

const OPEN_RE = /\b(opening|beginning|starting)\s+balance\b/i;
const CLOSE_RE = /\b(closing|ending)\s+balance\b/i;

function balanceKind(description: string): "opening" | "closing" | null {
  if (OPEN_RE.test(description)) return "opening";
  if (CLOSE_RE.test(description)) return "closing";
  return null;
}

/**
 * Only real direction words count. "DEBIT_CARD" and "ACH_DEBIT" name the instrument
 * and must not override a sign or a Details column of CREDIT/DEBIT.
 */
export function directionalLabel(raw: string): DirectionLabel | null {
  const s = raw.trim().toLowerCase().replace(/[_]+/g, " ").replace(/\s+/g, " ");
  if (!s) return null;
  if (/^(payment|autopay|auto pay|automatic payment)$/.test(s)) return "transfer";
  if (/\bcard\b/.test(s)) return null;
  if (/^(credit|cr|deposit|deposits)$/.test(s)) return "income";
  if (/^(debit|dr|withdrawal|withdrawals)$/.test(s)) return "expenditure";
  if (s === "ach credit" || s === "misc credit") return "income";
  if (s === "ach debit" || s === "misc debit") return "expenditure";
  return null;
}

export type ParseCsvOptions = { dateOrder?: DateOrder };

export function parseBankCsv(text: string, options: ParseCsvOptions = {}): CsvImportResult {
  const warnings: string[] = [];
  const errors: CsvIssue[] = [];
  const empty = (partial: Partial<CsvImportResult> = {}): CsvImportResult => ({
    candidates: [],
    errors,
    warnings,
    amountMode: null,
    dateOrder: options.dateOrder ?? "mdy",
    dateOrderAmbiguous: false,
    openingCents: null,
    closingCents: null,
    accountKind: "asset",
    decimalStyle: "dot",
    ...partial,
  });

  if (!text || !text.trim()) {
    errors.push({ line: 1, message: "That file is empty." });
    return empty();
  }

  const delimiter = detectDelimiter(text);
  const parsed = parseDelimited(text, delimiter);
  if (parsed.error) {
    errors.push({ line: parsed.line ?? 1, message: parsed.error });
    return empty();
  }
  if (parsed.rows.length === 0) {
    errors.push({ line: 1, message: "No rows found. Export a transaction CSV from your bank and try again." });
    return empty();
  }

  const header = findHeader(parsed.rows);
  if (!header) {
    errors.push({
      line: 1,
      message:
        "No Date column together with Amount or Debit/Credit. Statement Desk needs a header row such as Date, Description, Amount — or Date, Description, Debit, Credit.",
    });
    return empty();
  }

  const rescued = rescueDescription(parsed.rows, header.index, header.cols);
  const cols = rescued.cols;
  if (rescued.warning) warnings.push(rescued.warning);
  const headerLabels = parsed.rows[header.index] ?? [];
  const samples: string[] = [];
  for (const row of parsed.rows.slice(header.index + 1)) {
    for (const index of [cols.amount, cols.debit, cols.credit, cols.balance]) {
      if (index >= 0 && cell(row, index).trim()) samples.push(cell(row, index));
    }
  }
  const decimalStyle = detectDecimalStyle(samples);
  const money = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return parseMoneyToken(trimmed, decimalStyle);
  };

  let openingCents: Cents | null = null;
  let closingCents: Cents | null = null;
  const takeBalance = (raw: string, kind: "opening" | "closing") => {
    const token = money(raw);
    if (!token) return;
    if (kind === "opening") openingCents = token.cents;
    else closingCents = token.cents;
  };

  for (const row of parsed.rows.slice(0, header.index)) {
    const joined = row.join(" ");
    const kind = balanceKind(joined);
    if (!kind) continue;
    for (const c of row) {
      const token = money(c);
      if (!token) continue;
      if (kind === "opening") openingCents = token.cents;
      else closingCents = token.cents;
    }
  }

  const dataRows = parsed.rows.slice(header.index + 1);
  const dateSamples = dataRows.map((r) => cell(r, cols.date)).filter(Boolean);
  const detected = detectDateOrder(dateSamples);
  const dateOrder = options.dateOrder ?? detected.order;
  if (detected.conflict) {
    warnings.push("Dates in this file mix month-first and day-first order. Ambiguous dates were read as month/day/year. Switch date order if the review dates look wrong.");
  } else if (detected.ambiguous && !options.dateOrder) {
    warnings.push("Every date in this file could be month/day or day/month. They were read as month/day/year. Switch date order if that is wrong.");
  }

  type Draft = {
    line: number;
    date: string;
    description: string;
    signedCents: Cents;
    suffix: "cr" | "dr" | null;
    columnType: DirectionLabel | null;
    detailsType: DirectionLabel | null;
    labelType: DirectionLabel | null;
    blankType: boolean;
    issue?: string;
  };

  const drafts: Draft[] = [];
  let skippedZero = 0;

  dataRows.forEach((row, offset) => {
    const line = header.index + offset + 2;
    let description = cell(row, cols.description).trim();
    let rowIssue: string | undefined;
    if (isNumericAmountText(description)) {
      const alt = merchantCell(row, cols, headerLabels);
      if (alt) description = alt;
      else {
        description = "";
        rowIssue = "Description looked like an amount, and no merchant name was found.";
      }
    }
    const dateRaw = cell(row, cols.date).trim();
    const kind = balanceKind(description);
    if (kind) {
      const raw = cols.balance >= 0 ? cell(row, cols.balance) : cols.amount >= 0 ? cell(row, cols.amount) : "";
      takeBalance(raw, kind);
      return;
    }
    if (!dateRaw && !description && row.every((c) => !c.trim())) return;

    const date = dateRaw ? parseDateToken(dateRaw, dateOrder) : null;
    if (!date) {
      errors.push({
        line,
        message: dateRaw
          ? `Could not read the date “${dateRaw}”. Use a real calendar date (YYYY-MM-DD or MM/DD/YYYY).`
          : "Missing a date.",
      });
      return;
    }
    if (!description && !rowIssue) {
      errors.push({ line, message: "Missing a description." });
      return;
    }

    const debitTok = cols.debit >= 0 ? money(cell(row, cols.debit)) : null;
    const creditTok = cols.credit >= 0 ? money(cell(row, cols.credit)) : null;
    const amountRaw = cols.amount >= 0 ? cell(row, cols.amount).trim() : "";
    const amountTok = amountRaw ? money(amountRaw) : null;
    const detailsType = directionalLabel(cell(row, cols.details));
    const labelType = directionalLabel(cell(row, cols.type));
    const blankType = cols.type >= 0 && !cell(row, cols.type).trim();

    if (amountRaw && !amountTok && !(debitTok || creditTok)) {
      errors.push({
        line,
        message: `Could not read the amount “${amountRaw}”. Use a number such as 12.50 or 12,50.`,
      });
      return;
    }

    let signedCents: Cents | null = null;
    let suffix: "cr" | "dr" | null = null;
    let columnType: DirectionLabel | null = null;
    const debitCents = debitTok ? Math.abs(debitTok.cents) : 0;
    const creditCents = creditTok ? Math.abs(creditTok.cents) : 0;
    if (cols.debit >= 0 || cols.credit >= 0) {
      if (debitCents > 0 && creditCents > 0) {
        errors.push({ line, message: "Both Debit and Credit are filled. Split the row or clear one column." });
        return;
      }
      if (debitCents > 0) {
        signedCents = debitTok?.cents ?? debitCents;
        columnType = "expenditure";
      } else if (creditCents > 0) {
        signedCents = creditTok?.cents ?? creditCents;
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

    drafts.push({
      line,
      date,
      description: description.slice(0, 160),
      signedCents,
      suffix,
      columnType,
      detailsType,
      labelType,
      blankType,
      issue: rowIssue,
    });
  });

  if (skippedZero > 0) {
    warnings.push(`Skipped ${skippedZero} zero-amount row${skippedZero === 1 ? "" : "s"}.`);
  }

  const useColumns = drafts.some((d) => d.columnType);
  const useType = !useColumns && drafts.some((d) => d.labelType || d.detailsType);
  const anyNegative = drafts.some((d) => d.signedCents < 0);
  const guess = detectSignConvention(drafts.map((d) => ({ description: d.description, signedCents: d.signedCents })));
  let amountMode: AmountMode | null = null;
  if (drafts.length) {
    if (useColumns) amountMode = { kind: "columns", liability: false };
    else if (useType) amountMode = { kind: "type", uncertain: false };
    else if (!anyNegative) amountMode = { kind: "magnitude" };
    else {
      amountMode = { kind: "signed", convention: guess.convention, uncertain: guess.uncertain, liability: guess.liability };
      if (guess.uncertain) {
        warnings.push("Sign convention is uncertain. Negative amounts were treated as spend (checking). If this is a card, use Flip income / spend.");
      }
    }
  }

  const candidates: TextCandidate[] = drafts.map((d, i) => {
    let type: TextCandidate["type"] = "expenditure";
    let transfer = isCardPayment(d.description) || d.labelType === "transfer" || d.detailsType === "transfer";
    let issue: string | undefined;
    const direction = d.detailsType && d.detailsType !== "transfer"
      ? d.detailsType
      : d.columnType && d.columnType !== "transfer"
        ? d.columnType
        : d.labelType && d.labelType !== "transfer"
          ? d.labelType
          : null;

    if (d.columnType === "expenditure" || d.columnType === "income") type = d.columnType;
    else if (direction === "income" || direction === "expenditure") type = direction;
    else if (useType && d.blankType && d.signedCents > 0 && !d.suffix) {
      issue = "Type is blank, so this row was not classified. Check it before keeping it.";
      type = "expenditure";
    } else if (amountMode?.kind === "magnitude") {
      type = inferType({ description: d.description, signedCents: d.signedCents, suffix: d.suffix, mode: "magnitude" });
    } else {
      type = inferType({
        description: d.description,
        signedCents: d.signedCents,
        suffix: d.suffix,
        mode: "signed",
        convention: guess.convention,
      });
    }
    if (transfer) type = "expenditure";

    const cents = Math.abs(d.signedCents);
    const candidate: TextCandidate = {
      key: `csv-${d.line}-${i}`,
      date: d.date,
      description: d.description,
      amount: centsToNumber(cents),
      amountCents: cents,
      type,
      confidence: issue || d.issue ? "low" : d.description.length >= 3 ? "medium" : "low",
      keep: !issue && !d.issue,
      transfer,
      issue: d.issue ?? issue,
    };
    candidate.importKey = importFingerprint(candidate);
    return candidate;
  });

  if (useType && candidates.some((c) => c.issue)) {
    warnings.push("One or more rows have a blank Type and were left unchecked. They are not treated as income.");
  }

  if (candidates.length === 0 && errors.length === 0) {
    errors.push({ line: 1, message: "The header was recognized, but no transaction rows had both a date and an amount." });
  }

  const accountKind: "asset" | "liability" = amountMode?.kind === "signed" && amountMode.liability ? "liability" : "asset";

  return {
    candidates,
    errors,
    warnings,
    amountMode,
    dateOrder,
    dateOrderAmbiguous: detected.ambiguous,
    openingCents,
    closingCents,
    accountKind,
    decimalStyle,
  };
}

export function conventionLabel(mode: AmountMode | null): string {
  if (!mode) return "No amount column detected";
  switch (mode.kind) {
    case "columns":
      return "Debit and credit columns — debit is spend, credit is income";
    case "type":
      return "Type column — only Debit/Credit words set direction. Card-payment types are transfers.";
    case "signed":
      return mode.uncertain
        ? "Signed amounts — convention is uncertain; negative was treated as spend"
        : mode.convention === "debit-negative"
          ? "Signed amounts — negative is spend (checking / QuickBooks)"
          : "Signed amounts — negative is a payment or credit (card file)";
    case "magnitude":
      return "Unsigned amounts — treated as spend unless the description is income (payroll, deposit, refund)";
    default: {
      const _never: never = mode;
      return _never;
    }
  }
}
