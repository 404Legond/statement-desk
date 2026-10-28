# UI craft brief — Statement Desk (flagship Platform)

Owner bar: **world-class / marketing-screenshot ready**. Match modern Intuit Platform density and chrome (reference: `screenshots/qbo-modern-reference.png`). Brand stays **Statement Desk / SD**. Not classic green-bar. Not AI slop.

Skills order before any UI touch: **Professional UI designer → Software engineer → Spacing and layout → Statement Desk UI craft**.

## Locked system (do not freestyle)

| Token | Value |
|---|---|
| Page bg | `#F4F5F8` |
| Surface | `#FFFFFF` · border `#E3E6EA` |
| Radius | **12px** cards · **8px** controls · **999** pills |
| Shadow | `0 1px 2px rgba(57,58,61,.06)` only (menus/dialogs may elevate) |
| Type | system-ui · greeting **32/700** · section **16/600** · body **14** · meta **12–13** muted `#6B6C72` |
| Accent | navy `#393A3D` · link `#0077C5` · green `#2CA01C` · warn `#C27700` |
| Sidebar | **232px** · **52px** horizontal rows · monochrome icons (distinct per item) · soft active wash + **3px** link bar · no “Apps” section labels · never icon-over-label rail |
| Top bar | **56px** · centered **40px** search pill · avatar only (opens Settings) |
| Grid | **8pt only** (4/8/12/16/24/32/40/48) · section gap **24** · content pad `clamp(24px, 2.8vw, 40px)` · max **1440** |

## Do

- Optical balance: left brand / center search / right avatar on one 56px axis.
- One H1 per page (shell `pageHead`). Panels own toolbars and cards — never a second giant title.
- Empty states fill the viewport with honest prompts (no fake `$0.00` demo money, no stock art).
- Money: tabular nums, right-aligned, mono-leaning amount columns. Shared baselines across metric columns.
- Menus: portal + fixed position, 40px rows, section label, Escape/arrow keys, never clipped by overflow.
- Profile: compact dialog (photo + name + workspace) with header / body / footer (Cancel + Save). Backup & restore stays behind a collapsed accordion. Opened from the top-bar avatar or workspace chip. Photo is a local resized JPEG data URL.
- Create (+): soft green filled row in sidebar; menu lists Import / Add income / Add expense / Export — no “New” section label.
- Brand mark: navy rounded tile with a single ledger page + green accent line (shared `BrandMark`, matches favicon).
- Autosave is silent — no “Saved / Saving / Not saved” chrome in the top bar.

## Don’t

- Gradients, purple blobs, emoji chrome, sparkle glyphs, decorative heroes.
- Mid-word truncated sidebar labels or icon-only docks under 160px.
- Competing CTAs (carousel + feed + create + another hero button stack).
- Disabled “Download” stubs — ship real local Blob downloads or omit the control.
- Intuit / QuickBooks logos or wordmarks as our brand (format label “QuickBooks CSV” is OK).
- Fake seeded demo transactions. Owner policy: real data only.
- Odd heights off the 8pt grid (38px search, 13px gaps, 22px titles that fight the shell).
- Save-status pills, theme/sun toggles, or “Private · local only” badges in chrome.
- Privacy sermon banners (“Nothing is uploaded”, “stays on this device”, “Local only” pills, Privacy FAQ side rails). Product copy stays terse and operational.

## Page checklist

1. **Home** — left greeting → hub tiles → activity feed → quiet create pills → glance + accounts → insights → recent table.
2. **Ledger** — dense dual register, sticky headers, amber needs-review, totals strip.
   Flagship register rules (QBO bank register, Stripe Dashboard tables):
   - 36px rows, 32px sticky header; money right-aligned, mono tabular numerals, no currency-symbol jitter.
   - Inline edit in place: Enter/F2 opens, Tab/Shift+Tab across, Enter/↓ down, Esc cancels — never a modal for a single cell.
   - Validate on commit: invalid cells stay open with `aria-invalid`, red inset ring and a one-line `role="alert"` message; never silently drop input.
   - Totals computed in integer cents (`engine.totals`) and pinned in a footer strip; selection swaps header to bulk actions with a count.
   - Empty state explains what belongs in the column plus one primary action; filtered-empty is a distinct, quieter message. No demo rows.
3. **Import** — drop zone + review table + side rail; same card radius/shadow as Home. **Send by phone** opens a QR pairing dialog; phone opens a mobile upload page and the file lands in the desktop Import flow.
4. **Categories** — live rules table + apply; suggest-only (never overwrite set categories).
5. **Export** — Income & Expenditure tax statement (annual + monthly Excel) plus live CSV / XLSX / PDF / JSON / QB CSV downloads generated in-browser.

## Ship bar

`npm test` + `npm run build` green. Smoke: Home, Ledger, Import, Categories, Export, Create menu, Settings open/save/close, `/` focuses search, sidebar nav. No unsolicited screenshot spam to owner.

## Import — craft rules (swarm research: Clatri, Bankflow, LibreFolio, Plaid/YNAB file import)

1. **Staged, never one-shot.** Select → Extract → Review → Confirm is always visible; nothing reaches the ledger without an explicit Confirm of a reviewed set.
2. **Exact duplicates excluded by default.** Matching date·amount·type·description rows are flagged, washed amber, and unchecked; the user can force-keep. Bulk "Keep non-duplicates / All / None" beats row-by-row clicking.
3. **Validate inline, block confirm.** Date, description and amount are editable in the review grid; bad cells get `aria-invalid` red borders while typing and revert on blur; a kept row with a blank description blocks Confirm with a visible count. Confirm opens a summary dialog (kept / duplicates / local-only).
4. **No privacy FAQ chrome.** Import rail shows Tips + keep-original toggle. Product behavior stays local; the UI does not preach it on every panel.
5. **Honest density.** Empty/zero states explain the next step and checklist; review shows kept counts and in/out totals in whole cents — never sample rows or fake money. Keyboard: Ctrl/⌘+Enter advances the stage.

## Categories / rules / Export (swarm)

- **Rules preview before apply.** Each rule row shows a tabular `Fills` count (uncategorized rows it would fill now, first match wins); the Apply button states the exact total and is disabled when nothing would change. The tester names the winning rule number.
- **Priority is visible.** Row `#` = evaluation order; ↑/↓ reorders and the Fills column updates live so the effect of reordering is obvious.
- **Export says exactly what leaves.** Scope chips × optional inclusive date range; invalid range (`From` > `To`) sets `aria-invalid` and blocks export. Confirm dialog lists format, row count, date span, income/spend (whole-cent sums) and Needs-review count. Esc cancels.
- **Tax I&E worksheet.** Tax-year picker → editable annual amounts (click to override) → add intermittent / discretionary / custom expense lines → monthly view → Excel with Statement + Monthly + Detail. Edits persist per year in localStorage. Vendor rules stay suggest-only.
- **No gray oceans.** Format card sizes to content (`flex: 0 0 auto`), no reserved min-height.
