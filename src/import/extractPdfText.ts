import * as pdfjs from "pdfjs-dist";
import { centsToNumber, parseMoneyToken, type Cents } from "../money";
import type { TextCandidate } from "./candidates";
import { detectDateOrder, findDateToken, parseDateToken } from "./dates";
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
    const parts: string[] = [];
    let lastY: number | null = null;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = "transform" in item && Array.isArray(item.transform) ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(lastY - y) > 2) parts.push("\n");
      else if (parts.length && !parts[parts.length - 1].endsWith("\n") && !parts[parts.length - 1].endsWith(" ")) {
        parts.push(" ");
      }
      parts.push(item.str);
      if (y !== null) lastY = y;
    }
    pages.push({ page: i, text: parts.join("").replace(/[ \t]+\n/g, "\n").trim() });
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
};

/**
 * Line heuristics only. A row is emitted when the same line has a real calendar
 * date and a money amount. Balance / total lines are not transactions.
 * When a line has two amounts, the first is the transaction and the last is the running balance.
 */
export function parseStatementText(fullText: string): PdfStatementParse {
  const lines = fullText.split(/\r?\n/);
  const dateSamples: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("--- page")) continue;
    const found = findDateToken(trimmed);
    if (found) dateSamples.push(found.raw);
  }
  const detected = detectDateOrder(dateSamples);
  const warnings: string[] = [];
  if (detected.conflict) {
    warnings.push("This statement mixes month-first and day-first dates. Ambiguous dates were read as month/day/year.");
  }

  const candidates: TextCandidate[] = [];
  let openingCents: Cents | null = null;
  let closingCents: Cents | null = null;
  let n = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("--- page")) continue;
    const amounts = findAmounts(trimmed);
    const kind = balanceKind(trimmed);
    if (kind === "opening" || kind === "closing") {
      const cents = amounts[0] ? Math.abs(amounts[0].cents) : null;
      if (cents) {
        if (kind === "opening") openingCents = cents;
        else closingCents = cents;
      }
      continue;
    }
    if (kind === "skip") continue;

    const foundDate = findDateToken(trimmed);
    if (!foundDate || amounts.length === 0) continue;
    const date = parseDateToken(foundDate.raw, detected.order);
    const primary = amounts[0];
    if (!date || !primary || primary.cents === 0) continue;

    let desc = trimmed;
    desc = desc.replace(foundDate.raw, " ");
    for (const amount of amounts) desc = desc.replace(amount.raw, " ");
    desc = desc.replace(/\s+/g, " ").trim();
    if (desc.length < 2) desc = trimmed;

    n += 1;
    const cents = Math.abs(primary.cents);
    const type = inferType({
      description: desc,
      signedCents: primary.cents,
      suffix: primary.suffix,
      mode: "magnitude",
    });
    candidates.push({
      key: `pdf-${n}`,
      date,
      description: desc.slice(0, 160),
      amount: centsToNumber(cents),
      amountCents: cents,
      type,
      confidence: desc.length >= 3 ? "medium" : "low",
      keep: true,
    });
  }

  return { candidates, openingCents, closingCents, warnings };
}

/** Candidates only — same rows `parseStatementText` would keep. */
export function candidatesFromText(fullText: string): TextCandidate[] {
  return parseStatementText(fullText).candidates;
}
