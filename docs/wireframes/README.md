# Statement Desk wireframes (v1)

**Status:** awaiting approval before UI implementation.  
**Open:** [index.html](./index.html) in a browser (static; no build).

## Screens

1. **Ledger** — primary workspace: Income | Expenditures, sticky headers, summary strip, Needs review.
2. **Ledger empty** — first-run with Import as the primary CTA.
3. **Import progress** — Reading → Pages → Text → Transactions → Totals check → Ready.
4. **Import review** — statement preview (if kept) + editable draft rows before commit.
5. **Categories & rules** — CRUD list + description-contains rules.
6. **Export** — format buttons + privacy note (local download only).
7. **Narrow shell** — collapsed sidebar labels under icons/text wrap.

## Decisions to approve

| # | Decision | Proposal |
|---|---|---|
| D1 | Column layout | Two equal panes; Income left (green tint header), Expenditures right (red tint header). |
| D2 | Top bar | Page title left; Saved · Export · Import right. Import is primary (teal). |
| D3 | Summary | Fixed bottom strip: Income · Expenditures · Net. Always visible on Ledger. |
| D4 | Needs review | Amber badge on row + filter chip in toolbar; sidebar Ledger shows count. |
| D5 | Import review | Split: left preview (optional), right draft table with Keep / Discard. |
| D6 | Sidebar | Ledger · Import · Categories · Export. Footer: Privacy / Erase. No purple. |
| D7 | Density | Compact rows (~32px), 13–14px body, tabular amounts right-aligned. |

## Out of scope for v1 chrome

Multi-account switcher, dashboard widgets, charts, cloud sync UI.
