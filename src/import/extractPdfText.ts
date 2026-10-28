import * as pdfjs from "pdfjs-dist";
import { centsToNumber, isNumericAmountText, parseMoneyToken, type Cents } from "../money";
import { importFingerprint, type TextCandidate } from "./candidates";
import { detectDateOrder, findDateToken, inferStatementPeriod, parseDateToken, type DateOrder } from "./dates";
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
};

export type ParseTextOptions = { dateOrder?: DateOrder };

/**
 * Line heuristics only. A row is emitted when the same line has a real calendar
 * date and a money amount. Balance / total lines are not transactions.
 * When a line has two amounts, the first is the transaction and the last is the running balance.
 */
export function parseStatementText(fullText: string, options: ParseTextOptions = {}): PdfStatementParse {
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
