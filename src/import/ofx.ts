import { parseToCents } from "../money";
import { importFingerprint, type TextCandidate } from "./candidates";

export type OfxImportResult = { candidates: TextCandidate[]; warnings: string[]; account?: string };

function tag(block: string, name: string): string {
  return (block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, "i"))?.[1] ?? "").trim();
}

function clean(value: string): string {
  return value.replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").trim();
}

/** Parse OFX 1.x SGML and OFX 2.x XML statement transactions locally. */
export function parseOfx(text: string): OfxImportResult {
  const candidates: TextCandidate[] = [];
  const warnings: string[] = [];
  const blocks = [...text.matchAll(/<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>))/gi)].map((m) => m[1]);
  const account = tag(text, "ACCTID") || undefined;
  for (const block of blocks) {
    const rawDate = tag(block, "DTPOSTED").slice(0, 8);
    const date = /^\d{8}$/.test(rawDate) ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}` : "";
    const cents = parseToCents(tag(block, "TRNAMT"));
    const description = clean(tag(block, "NAME") || tag(block, "MEMO") || tag(block, "FITID"));
    if (!date || cents === null || !description) {
      warnings.push("Skipped an OFX transaction with a missing date, amount, or description.");
      continue;
    }
    const row: TextCandidate = {
      key: crypto.randomUUID(), date, description, amount: Math.abs(cents) / 100, amountCents: Math.abs(cents),
      type: cents >= 0 ? "income" : "expenditure", confidence: "medium", keep: true, account,
    };
    row.importKey = importFingerprint(row);
    candidates.push(row);
  }
  if (!candidates.length && !warnings.length) warnings.push("No OFX transactions were found.");
  return { candidates, warnings, account };
}
