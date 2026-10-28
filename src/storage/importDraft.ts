/** Autosave Import review rows so a refresh doesn’t throw away in-progress work. */

import { getDb } from "./db";
import type { TextCandidate } from "../import/extractPdfText";

const KEY = "import-draft";

export type ImportDraft = {
  fileName: string;
  statementId: string | null;
  candidates: TextCandidate[];
  extractMeta: string | null;
  savedAt: string;
};

export async function saveImportDraft(draft: Omit<ImportDraft, "savedAt">): Promise<void> {
  const db = await getDb();
  const row: ImportDraft & { key: string } = {
    key: KEY,
    ...draft,
    savedAt: new Date().toISOString(),
  };
  await db.put("meta", row as never);
}

export async function loadImportDraft(): Promise<ImportDraft | null> {
  const db = await getDb();
  const row = (await db.get("meta", KEY)) as (ImportDraft & { key?: string }) | undefined;
  if (!row || !Array.isArray(row.candidates) || row.candidates.length === 0) return null;
  return {
    fileName: String(row.fileName || "statement"),
    statementId: row.statementId ?? null,
    candidates: row.candidates,
    extractMeta: row.extractMeta ?? null,
    savedAt: String(row.savedAt || ""),
  };
}

export async function clearImportDraft(): Promise<void> {
  const db = await getDb();
  await db.delete("meta", KEY);
}
