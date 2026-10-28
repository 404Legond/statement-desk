import * as pdfjs from "pdfjs-dist";
import { centsToNumber, formatCents, isNumericAmountText, parseMoneyToken, type Cents } from "../money";
import { importFingerprint, type TextCandidate } from "./candidates";
import type { AmountMode } from "./csv";
import { detectDateOrder, findDateToken, inferStatementPeriod, parseDateToken, type DateContext, type DateOrder } from "./dates";
import { inferType } from "./direction";

/** Local-only PDF text extract via pdf.js. Nothing leaves the browser. */

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export type PdfPageText = {
  page: number;
  text: string;
};

export type PositionedText = { str: string; x: number; y: number };

/** Reading order: rows top-to-bottom, cells left-to-right. PDF text often arrives column by column. */
export function joinPositionedText(items: readonly PositionedText[]): string {
  const sorted = items.filter((item) => item.str !== "").sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; parts: PositionedText[] }[] = [];
  for (const item of sorted) {
    const line = lines.length ? lines[lines.length - 1] : null;
    if (line && Math.abs(line.y - item.y) <= 2) line.parts.push(item);
    else lines.push({ y: item.y, parts: [item] });
  }
  return lines
    .map((line) => line.parts.sort((a, b) => a.x - b.x).map((part) => part.str).join(" ").replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export type PdfExtractResult = {
  pageCount: number;
  pages: PdfPageText[];
  /** Full document text with page breaks. */
  fullText: string;
};

export async function extractPdfText(data: ArrayBuffer): Promise<PdfExtractResult> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages: PdfPageText[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const positioned: PositionedText[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const transform = "transform" in item && Array.isArray(item.transform) ? item.transform : null;
      positioned.push({
        str: item.str,
        x: typeof transform?.[4] === "number" ? transform[4] : 0,
        y: typeof transform?.[5] === "number" ? transform[5] : 0,
      });
    }
    pages.push({ page: i, text: joinPositionedText(positioned) });
  }
  return {
    pageCount: doc.numPages,
    pages,
    fullText: pages.map((p) => `--- page ${p.page} ---\n${p.text}`).join("\n\n"),
  };
}

export type { DupKeyFields, TextCandidate } from "./candidates";
export { markDuplicates } from "./candidates";

const AMOUNT_RE =
  /(?<![A-Za-z0-9])(\(?)(-?\$?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})(\)?)\s*(CR|DR)?(?![A-Za-z])/gi;

type FoundAmount = { raw: string; cents: number; suffix: "cr" | "dr" | null };

function findAmounts(line: string): FoundAmount[] {
  const out: FoundAmount[] = [];
  for (const m of line.matchAll(AMOUNT_RE)) {
    const suffixRaw = m[4]?.toLowerCase();
    const suffix = suffixRaw === "cr" ? "cr" : suffixRaw === "dr" ? "dr" : null;
    const numeric = `${m[1] ?? ""}${m[2] ?? ""}${m[3] ?? ""}`;
    const token = parseMoneyToken(suffix ? `${numeric}${suffix}` : numeric);
    if (!token) continue;
    out.push({ raw: m[0], cents: token.cents, suffix: token.suffix ?? suffix });
  }
  return out;
}

function balanceKind(line: string): "opening" | "closing" | "skip" | null {
  if (/\b(opening|beginning|starting)\s+balance\b/i.test(line) || /\bbalance forward\b/i.test(line)) return "opening";
  if (/\b(closing|ending)\s+balance\b/i.test(line)) return "closing";
  if (/^\s*(total|totals|subtotal)\b/i.test(line)) return "skip";
  return null;
}

export type PdfStatementParse = {
  candidates: TextCandidate[];
  openingCents: Cents | null;
  closingCents: Cents | null;
  warnings: string[];
  dateOrder: DateOrder;
  dateOrderAmbiguous: boolean;
  /** Set for statements whose signs come from sections, not from an unsigned guess. */
  amountMode?: AmountMode | null;
  accountKind?: "asset" | "liability";
};

export type ParseTextOptions = { dateOrder?: DateOrder };

type BoaSection = "summary" | "deposits" | "withdrawals" | "atm" | "other" | "checks" | "fees" | "daily";

const BOA_TXN_SECTIONS = new Set<BoaSection>(["deposits", "withdrawals", "atm", "other", "checks", "fees"]);

const BOA_DATE_START = /^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/;

const BOA_SECTION_LABEL: Record<Exclude<BoaSection, "summary" | "daily">, string> = {
  deposits: "Deposits",
  withdrawals: "Withdrawals",
  atm: "ATM and debit card subtractions",
  other: "Other subtractions",
  checks: "Checks",
  fees: "Service fees",
};

/** Drop a trailing "- continued" so page-2 headers match the first page. */
function boaHeading(line: string): string {
  return line.replace(/\s+/g, " ").replace(/\s*[-–—]?\s*continued\s*$/i, "").trim();
}

/**
 * Personal statements say "additions" / "subtractions".
 * Business statements say "credits" / "debits". Either form, with or without "- continued".
 */
export function isBoaCheckingStatement(text: string): boolean {
  const hasDeposits = /deposits and other (credits|additions)/i.test(text);
  const hasWithdrawals = /withdrawals and other (debits|subtractions)/i.test(text);
  return hasDeposits && hasWithdrawals;
}

function boaSection(line: string): BoaSection | null {
  if (findAmounts(line).length > 0) return null;
  const s = boaHeading(line);
  if (/^account summary$/i.test(s)) return "summary";
  if (/^deposits and other (credits|additions)$/i.test(s)) return "deposits";
  if (/^withdrawals and other (debits|subtractions)$/i.test(s)) return "withdrawals";
  if (/^atm and debit card subtractions$/i.test(s)) return "atm";
  if (/^other subtractions$/i.test(s)) return "other";
  if (/^checks$/i.test(s)) return "checks";
  if (/^service fees$/i.test(s)) return "fees";
  if (/^daily (ledger|ending) balances$/i.test(s)) return "daily";
  return null;
}

/** Summary rows and "Total …" lines. A leading minus means the section is money out. */
function summarySectionTotal(line: string): { section: Exclude<BoaSection, "summary" | "daily">; cents: Cents } | null {
  const s = line.replace(/\s+/g, " ").trim();
  if (BOA_DATE_START.test(s)) return null;
  const amounts = findAmounts(s);
  const last = amounts[amounts.length - 1];
  if (!last || last.cents === 0) return null;
  let section: Exclude<BoaSection, "summary" | "daily"> | null = null;
  if (/deposits and other (credits|additions)/i.test(s)) section = "deposits";
  else if (/withdrawals and other (debits|subtractions)/i.test(s)) section = "withdrawals";
  else if (/atm and debit card subtractions/i.test(s)) section = "atm";
  else if (/other subtractions/i.test(s)) section = "other";
  else if (/\bchecks\b/i.test(s) && !/checkcard/i.test(s)) section = "checks";
  else if (/service fees/i.test(s)) section = "fees";
  if (!section) return null;
  return { section, cents: Math.abs(last.cents) };
}

function isBoaPhoneOrAddress(line: string): boolean {
  if (/1\.888\.|1-888-|BUSINESS\s*\(/i.test(line)) return true;
  if (/\(\d\.\d{3}\.\d{3}\.\d{4}\)/.test(line)) return true;
  if (/\bP\.?\s*O\.?\s+Box\b/i.test(line)) return true;
  if (/,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/.test(line) && !BOA_DATE_START.test(line)) return true;
  return false;
}

function summaryBalance(line: string): { kind: "opening" | "closing"; cents: Cents } | null {
  const beginning = /\bbeginning balance\b/i.test(line);
  const ending = /\bending balance\b/i.test(line);
  if (!beginning && !ending) return null;
  if (BOA_DATE_START.test(line)) return null;
  const amounts = findAmounts(line);
  const last = amounts[amounts.length - 1];
  if (!last) return null;
  return { kind: beginning ? "opening" : "closing", cents: Math.abs(last.cents) };
}

function isBoaSkipLine(line: string): boolean {
  const s = line.replace(/\s+/g, " ").trim();
  if (!s || s.startsWith("--- page")) return true;
  if (/^total\b/i.test(s)) return true;
  if (/^(date|description|amount|check number|balance)(\s|$)/i.test(s)) return true;
  return false;
}

/**
 * BoA checking PDFs list additions and subtractions in named sections.
 * Amounts in those tables are unsigned; the section sets the sign.
 * Summary, section totals, and the daily balance grid are not transactions.
 * Dates are always US month/day.
 */
export function parseBoaCheckingStatement(fullText: string): PdfStatementParse {
  const lines = fullText.split(/\r?\n/);
  const period = inferStatementPeriod(fullText);
  const dateCtx: DateContext = { order: "mdy", year: period.year, periodStart: period.start, periodEnd: period.end };
  let section: BoaSection | null = null;
  let openingCents: Cents | null = null;
  let closingCents: Cents | null = null;
  const candidates: TextCandidate[] = [];
  const sectionOf: BoaSection[] = [];
  const expected = new Map<Exclude<BoaSection, "summary" | "daily">, Cents>();
  const entered = new Set<BoaSection>();
  let n = 0;

  const cleanDescription = (line: string, dateRaw: string, amounts: FoundAmount[]): string => {
    let desc = line.replace(dateRaw, " ");
    for (const amount of amounts) desc = desc.replace(amount.raw, " ");
    return desc.replace(/\s+/g, " ").replace(/\*+/g, " ").trim();
  };

  let index = 0;
  while (index < lines.length) {
    const trimmed = lines[index].replace(/\s+/g, " ").trim();
    index += 1;
    if (!trimmed || trimmed.startsWith("--- page")) continue;

    const nextSection = boaSection(trimmed);
    if (nextSection) {
      section = nextSection;
      entered.add(nextSection);
      continue;
    }

    const balance = summaryBalance(trimmed);
    if (balance) {
      if (balance.kind === "opening") openingCents = balance.cents;
      else closingCents = balance.cents;
      continue;
    }
    const sectionTotal = summarySectionTotal(trimmed);
    if (sectionTotal) expected.set(sectionTotal.section, sectionTotal.cents);
    if (isBoaSkipLine(trimmed) || isBoaPhoneOrAddress(trimmed)) continue;
    if (section === "summary" || section === "daily" || section === null || !BOA_TXN_SECTIONS.has(section)) continue;

    const dateMatch = BOA_DATE_START.exec(trimmed);
    if (!dateMatch) continue;

    let blob = trimmed;
    let guard = 0;
    if (findAmounts(blob).length === 0) {
      while (guard < 2 && index < lines.length) {
        const next = lines[index].replace(/\s+/g, " ").trim();
        if (!next || next.startsWith("--- page") || boaSection(next) || isBoaSkipLine(next) || isBoaPhoneOrAddress(next) || BOA_DATE_START.test(next) || summaryBalance(next)) break;
        blob = `${blob} ${next}`;
        index += 1;
        guard += 1;
        if (findAmounts(blob).length > 0) break;
      }
    }

    const amounts = findAmounts(blob);
    const primary = amounts[amounts.length - 1];
    const date = parseDateToken(dateMatch[1], "mdy", dateCtx);
    if (!date || !primary || primary.cents === 0) continue;

    let desc = cleanDescription(blob, dateMatch[1], amounts);
    const checkNo = section === "checks" ? desc.match(/\b(\d{3,6})\b/)?.[1] : undefined;
    if (section === "checks" && checkNo) desc = `Check ${checkNo}`;
    else if (!/[A-Za-z]{2,}/.test(desc) || isNumericAmountText(desc)) {
      desc = section === "checks" ? "Check" : section === "fees" ? "Service fee" : section === "deposits" ? "Deposit" : "Withdrawal";
    }

    const type = section === "deposits" ? "income" : "expenditure";
    const cents = Math.abs(primary.cents);
    n += 1;
    const candidate: TextCandidate = {
      key: `pdf-${n}`,
      date,
      description: desc.slice(0, 160),
      amount: centsToNumber(cents),
      amountCents: cents,
      type,
      confidence: "medium",
      keep: true,
    };
    candidate.importKey = importFingerprint(candidate);
    candidates.push(candidate);
    sectionOf.push(section);
  }

  const warnings: string[] = [];
  const parsedSum = new Map<Exclude<BoaSection, "summary" | "daily">, Cents>();
  candidates.forEach((row, i) => {
    const key = sectionOf[i];
    if (!key || key === "summary" || key === "daily") return;
    parsedSum.set(key, (parsedSum.get(key) ?? 0) + Math.abs(row.amountCents ?? 0));
  });
  for (const [key, want] of expected) {
    if (!entered.has(key) && !(parsedSum.get(key) ?? 0)) continue;
    const got = parsedSum.get(key) ?? 0;
    if (got === want) continue;
    warnings.push(
      `${BOA_SECTION_LABEL[key]} is off by ${formatCents(Math.abs(got - want))}. Parsed ${formatCents(got)}, summary ${formatCents(want)}.`,
    );
  }

  const amountMode: AmountMode = { kind: "signed", convention: "debit-negative", uncertain: false, liability: false };
  return {
    candidates,
    openingCents,
    closingCents,
    warnings,
    dateOrder: "mdy",
    dateOrderAmbiguous: false,
    amountMode,
    accountKind: "asset",
  };
}

/**
 * Line heuristics only. A row is emitted when the same line has a real calendar
 * date and a money amount. Balance / total lines are not transactions.
 * When a line has two amounts, the first is the transaction and the last is the running balance.
 * Bank of America checking statements are parsed by section instead.
 */
export function parseStatementText(fullText: string, options: ParseTextOptions = {}): PdfStatementParse {
  if (isBoaCheckingStatement(fullText)) return parseBoaCheckingStatement(fullText);
  const lines = fullText.split(/\r?\n/);
  const dateSamples: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("--- page")) continue;
    const found = findDateToken(trimmed);
    if (found) dateSamples.push(found.raw);
  }
  const detected = detectDateOrder(dateSamples);
  const dateOrder = options.dateOrder ?? detected.order;
  const period = inferStatementPeriod(fullText);
  const warnings: string[] = [];
  if (detected.conflict) {
    warnings.push("This statement mixes month-first and day-first dates. Ambiguous dates were read as month/day/year. Switch date order if the review dates look wrong.");
  } else if (detected.ambiguous && !options.dateOrder) {
    warnings.push("Every date in this statement could be month/day or day/month. They were read as month/day/year. Switch date order if that is wrong.");
  }
  const dateCtx = { order: dateOrder, year: period.year, periodStart: period.start, periodEnd: period.end };
  if (dateSamples.some((raw) => /^\d{1,2}[/.-]\d{1,2}$/.test(raw)) && !period.year) {
    warnings.push("Some lines have a month and day but no year, and no statement period was found, so those lines were skipped.");
  }

  const candidates: TextCandidate[] = [];
  let openingCents: Cents | null = null;
  let closingCents: Cents | null = null;
  let previousBalance: Cents | null = null;
  let n = 0;
  const skippedNotes: string[] = [];

  const cleanDescription = (line: string, dateRaw: string | null, amounts: FoundAmount[]): string => {
    let desc = line;
    if (dateRaw) desc = desc.replace(dateRaw, " ");
    for (const amount of amounts) desc = desc.replace(amount.raw, " ");
    return desc.replace(/\s+/g, " ").trim();
  };
  const merchantName = (value: string): boolean => /[A-Za-z]{2,}/.test(value) && !isNumericAmountText(value);

  let index = 0;
  while (index < lines.length) {
    const trimmed = lines[index].trim();
    index += 1;
    if (!trimmed || trimmed.startsWith("--- page")) continue;
    let amounts = findAmounts(trimmed);
    const kind = balanceKind(trimmed);
    if (kind === "opening" || kind === "closing") {
      const cents = amounts[0] ? amounts[0].cents : null;
      if (cents !== null) {
        if (kind === "opening") {
          openingCents = cents;
          previousBalance = cents;
        } else closingCents = cents;
      }
      continue;
    }
    if (kind === "skip") continue;

    const foundDate = findDateToken(trimmed);
    if (foundDate && amounts.length === 0) {
      const next = lines[index]?.trim() ?? "";
      const nextAmounts = next ? findAmounts(next) : [];
      const nextDate = next ? findDateToken(next) : null;
      if (next && nextAmounts.length > 0 && !nextDate && balanceKind(next) === null) {
        amounts = nextAmounts;
        index += 1;
      } else {
        continue;
      }
    }
    if (!foundDate && amounts.length === 0) continue;
    if (amounts.length === 0) continue;
    const date = foundDate ? parseDateToken(foundDate.raw, dateOrder, dateCtx) : null;
    const primary = amounts[0];
    if (!date || !primary || primary.cents === 0) {
      if (primary && primary.cents !== 0) {
        const why = !foundDate
          ? "no date"
          : /^\d{1,2}[/.-]\d{1,2}$/.test(foundDate?.raw ?? "") && !dateCtx.year
            ? "month/day without a year"
            : `unreadable date “${foundDate?.raw ?? ""}”`;
        skippedNotes.push(`Skipped a line (${why}): ${trimmed.slice(0, 80)}`);
      }
      continue;
    }

    let desc = cleanDescription(trimmed, foundDate?.raw ?? null, amounts);
    if (!merchantName(desc)) {
      const next = lines[index]?.trim() ?? "";
      const nextDate = next ? findDateToken(next) : null;
      const nextAmounts = next ? findAmounts(next) : [];
      const nextIsRow = Boolean(nextDate && nextAmounts.length > 0);
      if (next && !next.startsWith("--- page") && !nextIsRow && balanceKind(next) === null && merchantName(next)) {
        desc = next.replace(/\s+/g, " ").trim();
        index += 1;
      }
    }
    let issue: string | undefined;
    if (!merchantName(desc) || isNumericAmountText(desc)) {
      desc = "";
      issue = "No merchant name on this line — the text looked like an amount.";
    }

    const balance = amounts.length >= 2 ? amounts[amounts.length - 1] : null;
    let type = inferType({
      description: desc,
      signedCents: primary.cents,
      suffix: primary.suffix,
      mode: "magnitude",
    });
    if (balance && previousBalance !== null) {
      const delta = balance.cents - previousBalance;
      if (delta !== 0 && Math.abs(Math.abs(delta) - Math.abs(primary.cents)) <= 1) {
        type = delta > 0 ? "income" : "expenditure";
      }
    }
    if (balance) previousBalance = balance.cents;

    n += 1;
    const cents = Math.abs(primary.cents);
    const candidate: TextCandidate = {
      key: `pdf-${n}`,
      date,
      description: desc.slice(0, 160),
      amount: centsToNumber(cents),
      amountCents: cents,
      type,
      confidence: issue || desc.length < 3 ? "low" : "medium",
      keep: !issue,
      issue,
    };
    candidate.importKey = importFingerprint(candidate);
    candidates.push(candidate);
  }

  warnings.push(...skippedNotes.slice(0, 3));
  if (skippedNotes.length > 3) warnings.push(`…and ${skippedNotes.length - 3} more skipped lines.`);

  return {
    candidates,
    openingCents,
    closingCents,
    warnings,
    dateOrder,
    dateOrderAmbiguous: detected.ambiguous,
  };
}

/** Candidates only — same rows `parseStatementText` would keep. */
export function candidatesFromText(fullText: string): TextCandidate[] {
  return parseStatementText(fullText).candidates;
}
