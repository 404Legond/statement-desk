import type { Transaction } from "../types";

/** CSV columns for the standard Statement Desk export. */
export const CSV_HEADERS = [
  "date",
  "type",
  "description",
  "merchant",
  "category",
  "account",
  "amount",
  "needsReview",
] as const;

export type CsvHeader = (typeof CSV_HEADERS)[number];

/** Escape a single CSV field (RFC 4180-ish). */
export function escapeCsvField(value: string | number | boolean): string {
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Build a CSV string from transactions.
 * Merchant is empty until the model grows that field; description stays as memo.
 * Amounts are positive; type distinguishes income vs expenditure.
 */
export function buildCsv(transactions: Transaction[]): string {
  const sorted = [...transactions].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.id.localeCompare(b.id);
  });

  const lines: string[] = [CSV_HEADERS.join(",")];
  for (const t of sorted) {
    const row = [
      escapeCsvField(t.date),
      escapeCsvField(t.type),
      escapeCsvField(t.description ?? ""),
      escapeCsvField(""), // merchant — not on Transaction yet
      escapeCsvField(t.category ?? ""),
      escapeCsvField(t.account ?? ""),
      escapeCsvField(formatAmount(t.amount)),
      escapeCsvField(t.needsReview ? "true" : "false"),
    ];
    lines.push(row.join(","));
  }
  return lines.join("\r\n") + (lines.length > 1 ? "\r\n" : "");
}

function formatAmount(n: number): string {
  if (!Number.isFinite(n)) return "0";
  // Keep two decimal places for money; strip trailing zeros only if whole.
  const fixed = n.toFixed(2);
  return fixed.endsWith(".00") ? String(Math.trunc(n)) : fixed;
}

/** Pretty JSON array; strips internal `demo` flag if present. */
export function buildJson(transactions: Transaction[]): string {
  const sorted = [...transactions].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.id.localeCompare(b.id);
  });
  const cleaned = sorted.map(({ demo: _demo, ...rest }) => rest);
  return `${JSON.stringify(cleaned, null, 2)}\n`;
}

/** Local calendar date for filenames: statement-desk-YYYY-MM-DD.ext */
export function exportFilename(ext: "csv" | "json", when: Date = new Date()): string {
  const y = when.getFullYear();
  const m = String(when.getMonth() + 1).padStart(2, "0");
  const d = String(when.getDate()).padStart(2, "0");
  return `statement-desk-${y}-${m}-${d}.${ext}`;
}

export type RecentExport = {
  name: string;
  at: string; // ISO
};

const RECENT_KEY = "statement-desk.recent-exports";
const RECENT_MAX = 8;

export function loadRecentExports(): RecentExport[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentExport =>
          !!x &&
          typeof x === "object" &&
          typeof (x as RecentExport).name === "string" &&
          typeof (x as RecentExport).at === "string",
      )
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

export function recordRecentExport(name: string, at: Date = new Date()): RecentExport[] {
  const entry: RecentExport = { name, at: at.toISOString() };
  const next = [entry, ...loadRecentExports().filter((e) => e.name !== name)].slice(
    0,
    RECENT_MAX,
  );
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // private mode / quota — ignore
  }
  return next;
}

/** Trigger a browser download from an in-memory string (no network). */
export function downloadTextFile(
  content: string,
  filename: string,
  mime: string,
): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the browser has started the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
