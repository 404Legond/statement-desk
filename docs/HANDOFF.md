# Statement Desk — Handoff

**Updated:** 2026-10-15 (America/New_York)  
**Repo:** https://github.com/404Legond/statement-desk  
**Local path:** `/workspace/statement-desk`  
**Branch:** `main`

## Status

Scaffold only. Vite + React + TypeScript app shell with:

- Design tokens (restrained finance UI: off-white / slate, single accent)
- App shell (sidebar + top bar)
- Empty Income | Expenditures spreadsheet with live totals placeholders
- IndexedDB storage stub (`idb`)
- Import / categories / export module stubs
- Product docs, privacy policy, README, Vitest placeholder, CI example in docs/examples/github-actions-ci.yml (push requires workflow scope)

**Not built yet:** OCR/extraction pipeline, review screen, cell editing/keyboard nav, rules engine, real exports, CLI, encrypted backups, erase-all UI.

## Prior project

Market research foundation (`404Legond/research-foundation`) is paused. Do not mix that codebase or Databento work into this repo. User will return to research later.

## Role split (team)

| Role | Owns |
|------|------|
| **Coordinator (Grok Bot)** | Priorities, merges to `main`, handoff freshness, privacy gate |
| **UI / Shell** | App chrome, spreadsheet grid UX, design tokens, “Saved” indicator |
| **Import** | Upload, processing states, extraction stubs → review screen (local only) |
| **Categories & rules** | Defaults, CRUD, auto-categorization rules |
| **Storage** | IndexedDB schema, autosave, erase-all, optional encrypted backup |
| **Export + CLI** | CSV / XLSX / PDF / JSON / QB CSV; planned `npx` or bin commands |
| **QA** | Privacy audit (no external fetch), accessibility, spreadsheet keyboard nav |

## Rules from the user

1. Private / local-only — no login, no cloud, no analytics.
2. UI must look like a real product team built it (not generic “AI purple”).
3. Finish current system quality before adding speculative features.
4. Keep handoff updated before usage limits.

## Next steps

1. Wire autosave: transaction CRUD → IndexedDB → “Saved” pulse.
2. Implement editable cells + keyboard navigation on both columns.
3. Build import review UI (mock extractor first; real local OCR later).
4. Default categories + rule engine.
5. Export menu (start with CSV + JSON).
6. CLI package entry for export/import of JSON backup.
7. Erase-all + privacy regression tests.

## Run

```bash
cd /workspace/statement-desk
npm install
npm run dev
npm test
npm run build
```
