# Statement Desk

Private, local-only web app that turns bank statements into an editable **Income | Expenditures** spreadsheet.

No login. No cloud. No analytics. All data stays in your browser (IndexedDB).

## Quick start

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

```bash
npm test          # Vitest
npm run build     # production build
npm run preview   # serve the build
```

## How to use Statement Desk for your taxes

Statement Desk stays on this computer. Nothing you import is uploaded. The tax screen is a labeling aid for you or a preparer — it is not tax advice, and it does not file a return.

1. **Import.** Open Import and drop a bank CSV (Date + Amount, or Debit and Credit columns) or a text PDF. Review every row. Flip income and spend if the file’s sign convention looks wrong. Confirm only the rows you want. Duplicates of rows already in the ledger are left unchecked. A second identical line in the same file is flagged and kept, so two real charges are not dropped; if the statement has opening and closing balances, the review screen says whether the kept rows reconcile.
2. **Categorize.** In Categories, map each category to a tax line (Schedule C, W-2 wages, personal, or transfer) and a default of business or personal. Rules such as `NETFLIX` → Subscriptions fill empty categories only. They never overwrite a category you already set.
3. **Mark the leftovers.** Open Taxes, pick the tax year, and mark any unspecified rows Business or Personal. Unspecified rows are left out of the net on purpose. Transfers and non-deductible lines are excluded. Personal wages stay off Schedule C.
4. **Check the totals.** Business income, deductible expenses, and net are summed in cents. If Needs review or Unmapped is not zero, fix those rows before you rely on the net.
5. **Hand it off.** Download the tax CSV (plain amounts, tax line, treatment, deductible) or the one-page PDF, or print the summary. **Excel:** Taxes → `Statement Desk 2025.xlsx` (the year you picked). That one workbook has a Monthly sheet (Jan–Dec), an Annual sheet, and a Transactions sheet. It always contains every month imported so far, so exporting again after February replaces the file and still includes January. For a full copy of the ledger, categories, rules, and edit history, use Settings → Backup & restore. Encrypted backups cannot be opened without the passphrase, and the passphrase is not stored.
6. **Keep a backup.** Browsers can clear site data. Download a backup before you erase anything. Erase all data is in Settings and reloads an empty workspace. There is no sample data.

## Privacy

See [docs/PRIVACY.md](docs/PRIVACY.md). Statement data must never be sent to external hosts. PDF text is read with pdf.js from the same origin. CSV is parsed in this page. Image OCR is not available — a scan without a text layer will not invent transactions.

## Product

Full brief: [docs/PRODUCT.md](docs/PRODUCT.md). Handoff / roles: [docs/HANDOFF.md](docs/HANDOFF.md).

## Planned CLI

Local commands (not shipped yet):

```bash
statement-desk export --format csv --out ./ledger.csv
statement-desk export --format json --out ./backup.json
statement-desk import-backup ./backup.json
```

Exports will write files on disk only—no network.

## Stack

- Vite + React + TypeScript
- CSS modules + design tokens (`src/styles/tokens.css`)
- IndexedDB via [`idb`](https://github.com/jakearchibald/idb)

## License

Private repository. All rights reserved unless otherwise noted.
