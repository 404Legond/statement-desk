import type { TaxLineDef } from "./taxLines";

const KEY = "sd-tax-worksheet-v1";

export type YearWorksheet = {
  /** User-added expense lines for this tax year. */
  customLines: { id: string; label: string }[];
  /** Absolute reported cents keyed by line id. */
  overrides: Record<string, number>;
};

export type WorksheetStore = Record<string, YearWorksheet>;

function emptyYear(): YearWorksheet {
  return { customLines: [], overrides: {} };
}

export function loadWorksheetStore(): WorksheetStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as WorksheetStore;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveWorksheetStore(store: WorksheetStore): void {
  localStorage.setItem(KEY, JSON.stringify(store));
}

export function getYearWorksheet(store: WorksheetStore, year: number): YearWorksheet {
  return store[String(year)] ?? emptyYear();
}

export function setYearWorksheet(
  store: WorksheetStore,
  year: number,
  next: YearWorksheet,
): WorksheetStore {
  return { ...store, [String(year)]: next };
}

export function customLinesAsDefs(year: YearWorksheet): TaxLineDef[] {
  return year.customLines.map((l) => ({
    id: l.id,
    label: l.label,
    kind: "expense" as const,
    aliases: [l.id, l.label],
    builtin: false,
  }));
}

export function parseMoneyToCents(raw: string): number | null {
  const s = raw.trim().replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!s || s === "-" || s === ".") return null;
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100);
  return Number.isFinite(n) ? n : null;
}
