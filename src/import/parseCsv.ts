import type { Transaction, TransactionType } from "../types";

export type DraftRow = {
  key: string;
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: string;
  account: string;
  needsReview: boolean;
  confidence: "high" | "medium" | "low";
  keep: boolean;
};

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function normalizeHeader(h: string): string {
  return h.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/\s+/g, " ");
}

function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!m) return null;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  const mo = String(Number(m[1])).padStart(2, "0");
  const d = String(Number(m[2])).padStart(2, "0");
  // Prefer MDY for US bank CSVs when first part > 12 is impossible for month;
  // if first > 12 treat as DMY.
  if (Number(m[1]) > 12) {
    return `${y}-${String(Number(m[2])).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
  }
  return `${y}-${mo}-${d}`;
}

function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[$£€,\s]/g, "").replace(/^\((.+)\)$/, "-$1");
  if (!cleaned || cleaned === "-") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function inferType(amount: number, typeCell?: string): TransactionType {
  const t = (typeCell ?? "").trim().toLowerCase();
  if (t === "income" || t === "credit" || t === "deposit") return "income";
  if (t === "expenditure" || t === "expense" || t === "debit" || t === "withdrawal") {
    return "expenditure";
  }
  return amount < 0 ? "expenditure" : "income";
}

export type ParseResult =
  | { ok: true; rows: DraftRow[]; warnings: string[] }
  | { ok: false; error: string };

/** Parse Statement Desk CSV or a simple Date,Description,Amount bank CSV. Local only. */
export function parseCsvText(text: string): ParseResult {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "CSV needs a header row and at least one data row." };
  }

  const headers = splitCsvLine(lines[0]).map(normalizeHeader);
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const iDate = idx(["date"]);
  const iDesc = idx(["description", "payee", "memo", "name"]);
  const iAmount = idx(["amount"]);
  const iType = idx(["type"]);
  const iCategory = idx(["category"]);
  const iAccount = idx(["account"]);
  const iReview = idx(["needs review", "needsreview"]);

  if (iDate < 0 || iDesc < 0 || iAmount < 0) {
    return {
      ok: false,
      error: "CSV must include Date, Description, and Amount columns.",
    };
  }

  const rows: DraftRow[] = [];
  const warnings: string[] = [];
  let skipped = 0;

  for (let li = 1; li < lines.length; li++) {
    const cols = splitCsvLine(lines[li]);
    if (cols.every((c) => !c)) continue;
    const date = parseDate(cols[iDate] ?? "");
    const description = (cols[iDesc] ?? "").trim();
    const amountRaw = parseAmount(cols[iAmount] ?? "");
    if (!date || !description || amountRaw === null) {
      skipped++;
      continue;
    }
    const type = inferType(amountRaw, iType >= 0 ? cols[iType] : undefined);
    const amount = Math.abs(amountRaw);
    const category = iCategory >= 0 ? (cols[iCategory] ?? "").trim() : "";
    const account = iAccount >= 0 ? (cols[iAccount] ?? "").trim() : "";
    let needsReview = true;
    if (iReview >= 0) {
      const v = (cols[iReview] ?? "").trim().toLowerCase();
      needsReview = v === "yes" || v === "true" || v === "1";
    } else if (!category) {
      needsReview = true;
    } else {
      needsReview = false;
    }

    const confidence: DraftRow["confidence"] =
      date && description && amount > 0 ? (category ? "high" : "medium") : "low";

    rows.push({
      key: `row-${li}`,
      date,
      description,
      amount,
      type,
      category,
      account,
      needsReview: needsReview || confidence !== "high",
      confidence,
      keep: true,
    });
  }

  if (skipped > 0) warnings.push(`Skipped ${skipped} row${skipped === 1 ? "" : "s"} with missing date, description, or amount.`);
  if (rows.length === 0) {
    return { ok: false, error: "No usable transaction rows found in that CSV." };
  }
  return { ok: true, rows, warnings };
}

export function draftsToTransactions(drafts: DraftRow[]): Transaction[] {
  const now = new Date().toISOString();
  return drafts
    .filter((d) => d.keep)
    .map((d) => ({
      id: crypto.randomUUID(),
      date: d.date,
      description: d.description,
      amount: d.amount,
      type: d.type,
      category: d.category,
      account: d.account || undefined,
      needsReview: d.needsReview,
      createdAt: now,
      updatedAt: now,
    }));
}
