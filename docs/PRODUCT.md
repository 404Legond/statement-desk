# Statement Desk — Product Brief

**Statement Desk** is a private, local-only web app that turns bank statements into an editable two-column Income and Expenditures spreadsheet.

## Principles

- **Local only.** No login, no accounts, no cloud storage, no analytics, no external data sharing.
- **Autosave.** Every edit persists to local storage so closing or refreshing the page loses nothing.
- **User in control.** Extracted rows are reviewable before they enter the ledger. Uncertain OCR is marked “Needs review,” never silently categorized.
- **Research ≠ authority.** Auto-categorization suggests; the user decides. Export and erase are explicit actions.

## Core workflow

1. Upload a bank statement (PDF, JPG, PNG, or scan).
2. The app extracts individual transactions (local processing; OCR/WASM assets bundled in-repo when added).
3. Transactions are separated into Income and Expenditures with low-confidence rows flagged.
4. The user reviews, edits, adds, deletes, recategorizes, and moves rows.
5. Changes autosave to IndexedDB on the user’s machine.
6. Export as CSV, XLSX, PDF summary, JSON backup, or QuickBooks-compatible CSV.
7. Optional CLI for the same export paths (planned).

## Main screen

Clean finance-workspace UI (inspired by QuickBooks in layout clarity, original in visual design):

- Sidebar + top bar
- Two side-by-side editable spreadsheet columns: **Income** | **Expenditures**
- Cell edit, Tab / Enter / arrow navigation
- Add / delete / move between columns
- Bulk select → change category, account, or type
- Sort (date, amount), filter (date, category, account, keyword, needs review), search
- Live footer: total income, total expenditures, net cash flow
- Subtle “Saved” indicator

## Statement import

Processing states: Reading file → Detecting pages → Extracting text → Finding transactions → Checking totals → Ready for review.

Pre-commit review screen: edit date / description / amount / type; keep / discard; highlight low-confidence OCR; duplicate detection; balance warning if totals do not match the statement.

**Income (typical):** deposits, payroll, refunds, transfers in, credits.  
**Expenditures (typical):** purchases, withdrawals, payments, fees, transfers out.  
**Uncertain:** Needs review.

## Categories and rules

Defaults: Paycheck, Deposit, Refund, Food, Groceries, Rent, Utilities, Subscriptions, Transportation, Shopping, Entertainment, Fees, Transfers.

Users can create, rename, and delete categories, and define simple rules (e.g. description contains “NETFLIX” → Subscriptions).

## Privacy and safety

- No login page, no user accounts, no cloud upload, no third-party tracking, no external requests for statement data.
- All processing on-device. Original statement files are not retained unless the user opts in.
- Encrypted local backups (planned). Permanent **Erase all data** removes statements, transactions, and saved files.
- See `docs/PRIVACY.md`.

## Export

- CSV, XLSX, PDF summary, JSON backup, QuickBooks-compatible CSV
- CLI parity for download/export commands (planned)

## Non-goals (v1)

- Multi-user sync, cloud backup services, brokerage or bank API connections, live trading, analytics SDKs.
