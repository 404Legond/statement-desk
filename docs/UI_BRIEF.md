# UI brief — Statement Desk (close classic QuickBooks Online recreation)

> **Owner direction (2026-10-15): "just recreate QuickBooks."** This supersedes the earlier
> "inspired by, not a copy" / restrained-teal guidance below. Match classic QBO chrome and density:
> QB green `#2CA01C` (hover `#248A18`, active nav `#108000`), light nav with green selection bar,
> green header strip, dense bank-register tables, amber "For review" rows, reconcile-style totals strip.
> **Never** use Intuit/QuickBooks logos, wordmarks, or the "QuickBooks" name as our brand —
> brand stays "Statement Desk" / "SD". Product rules unchanged: local-only, no login/cloud,
> Income | Expenditures ledger, Import / Categories / Export. No purple, gradients, emoji chrome.


Goal: look like a real product team shipped a finance tool. Avoid generic “AI SaaS” (purple gradients, oversized rounded cards, decorative blobs, Inter-everywhere, random illustration).

## What QuickBooks Online does well (patterns to learn)

1. **Left sidebar as primary wayfinding**
   - Persistent, narrow, scannable labels (not icon-only).
   - Hub-and-spoke: few top-level areas, then task pages inside (they cut a long flat list ~50%).
   - Pins / bookmarks for frequent destinations; “+ Create” for the primary action.
   - Global search for amounts, merchants, transactions.

2. **Workspace hierarchy**
   - Shell (sidebar + top bar) stays put; content pane changes.
   - Top bar carries page title + primary actions (Import, Export), not navigation.
   - Dense data first: tables/ledgers get most of the pixels; chrome is quiet.

3. **Home / attention patterns**
   - “Needs attention” style queues for uncertain OCR rows — we use “Needs review”.
   - Cards/widgets are optional; ledger is the hero, not a dashboard of fluff.

4. **Visual language (approximate, not Intuit branding)**
   - Cool gray canvas, white panels, thin 1px borders, soft elevation (not thick shadows).
   - One quiet brand accent for primary buttons and active nav (ours: restrained teal).
   - Semantic greens/reds for income/expense — muted, not neon.
   - Compact type (≈13–15px body), tabular numbers for money columns.
   - Small corner radius (4–6px). No glassmorphism.

## Statement Desk mapping

| QB idea | Our version |
|---|---|
| Apps hubs | Ledger · Import · Categories · Export |
| + Create | Import statement (primary) |
| Bank feed / review | Import review screen before commit |
| Needs Attention | Needs review filter + badge on uncertain rows |
| Reports | Export PDF summary / CSV |
| Global search | Search descriptions & merchants in ledger |

## Hard “not AI-generated” rules

- No purple/indigo default theme, no gradient hero, no stock illustration, no emoji in chrome.
- Prefer IBM Plex / system UI already in tokens; keep weights 400–600 only.
- Prefer real spreadsheet density over large empty cards.
- States: empty, loading, error, low-confidence — designed deliberately, not spinners alone.
- Keyboard focus rings visible and consistent.
- Motion: only subtle “Saved” pulse; no page transitions for their own sake.

## First polish pass (UI role)

1. Tighten AppShell: active nav bar, hover, focus, collapse on narrow widths.
2. Top bar: page title left; Saved · Export · Import right.
3. Ledger: two equal columns with sticky headers, zebra optional, money right-aligned mono.
4. Bottom summary strip: Income · Expenditures · Net — always visible.
5. Import review: statement preview (if kept) beside editable draft rows.

Do not copy Intuit logos, green brand, or exact iconography.
