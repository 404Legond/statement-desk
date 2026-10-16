import * as pdfjs from "pdfjs-dist";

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

export type TextCandidate = {
  key: string;
  date: string;
  description: string;
  amount: number;
  type: "income" | "expenditure";
  confidence: "low" | "medium";
  keep: boolean;
  /** True when date+amount+type+description match an existing ledger row. */
  duplicate?: boolean;
};

const DATE_RE = /(\d{4}-\d{2}-\d{2})|(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/;
const AMOUNT_RE = /(?:^|[\s$])(-?\$?\d{1,3}(?:,\d{3})*(?:\.\d{2})|-?\$?\d+\.\d{2})(?:\s|$)/;

function toIsoDate(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!m) return null;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a > 12) return `${y}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`;
  return `${y}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`;
}

function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[$£€,\s]/g, "").replace(/^\((.+)\)$/, "-$1");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Naive line heuristics — candidates only, always low/medium confidence.
 * Never invents rows without both a date and an amount on the same line.
 */
export function candidatesFromText(fullText: string): TextCandidate[] {
  const out: TextCandidate[] = [];
  const lines = fullText.split(/\r?\n/);
  let n = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("--- page")) continue;
    const dm = trimmed.match(DATE_RE);
    const am = trimmed.match(AMOUNT_RE);
    if (!dm || !am) continue;
    const date = toIsoDate(dm[0]);
    const amountRaw = parseAmount(am[1] ?? am[0]);
    if (!date || amountRaw === null || amountRaw === 0) continue;
    let desc = trimmed.replace(dm[0], " ").replace(am[0], " ").replace(/\s+/g, " ").trim();
    if (desc.length < 2) desc = trimmed;
    n += 1;
    const incomeHint =
      /\b(deposit|payroll|salary|refund|interest|credit|direct\s*dep|ach\s*credit|wire\s*in)\b/i.test(
        desc,
      );
    // Bank PDF lines are usually abs amounts; default spend unless sign or wording says credit.
    const type: TextCandidate["type"] =
      amountRaw < 0 || incomeHint ? "income" : "expenditure";
    out.push({
      key: `pdf-${n}`,
      date,
      description: desc.slice(0, 160),
      amount: Math.abs(amountRaw),
      type,
      confidence: desc.length >= 3 ? "medium" : "low",
      keep: true,
    });
  }
  return out;
}

export type DupKeyFields = {
  date: string;
  description: string;
  amount: number;
  type: "income" | "expenditure";
};

function normDesc(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

function rowKey(r: DupKeyFields): string {
  return `${r.date}|${r.type}|${r.amount.toFixed(2)}|${normDesc(r.description)}`;
}

/** Flag candidates that already exist in the ledger; leave duplicates unchecked. */
export function markDuplicates(
  candidates: TextCandidate[],
  existing: DupKeyFields[],
): TextCandidate[] {
  const seen = new Set(existing.map(rowKey));
  return candidates.map((c) => {
    const dup = seen.has(rowKey(c));
    if (!dup) return { ...c, duplicate: false };
    return { ...c, duplicate: true, keep: false, confidence: "low" };
  });
}
