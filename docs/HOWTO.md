# How to use Statement Desk (first statement)

Live app: **https://98b553f6c1ac49d8.flypod.page**

Your ledger stays in **this browser** (IndexedDB) on this same site address. Look for the green **Saved** chip in the top bar after edits. Refresh keeps your data — opening a *different* URL (or a brand-new host) starts an empty ledger.

## 1. Open the app
Open the live link (or `npm run dev` locally). You’ll see Home — Import or add rows to get started.

## 2. Import a statement
1. Sidebar → **Import** (or Home → Import statement).
2. **Choose file** — PDF / JPG / PNG.
3. Or **From another device** — scan the QR / copy the link on your phone or other laptop, upload there, and it lands here.

## 3. Review (less work)
- **Type:** Income vs Spend (Zelle *to you* → Income).
- **Category:** auto-filled for tax — Supplies, Vehicle, Advertising, Insurance, Phone/Net, Other biz…
- Click a category pill to cycle if it’s wrong.
- Uncheck junk / duplicates, then **Confirm**.

These match your Income & Expenditure statement lines (Supplies and materials, Vehicle / business mileage, Advertising, Insurance and licenses, Phone and internet, Other business expenses).

## 4. See it in the Ledger
After confirm, Ledger opens with your rows. Edits autosave — watch **Saved**.

## 5. Come back later
- Refresh keeps your ledger.
- Home → **Continue in Ledger**.
- Unfinished Import review is restored if you left mid-way.

## 6. Other laptop
Profile (avatar) → **Backup & restore** → **Send to another device**  
Set a passphrase, copy the claim link, open it on the other laptop, restore.

## 7. Updates
When a new deploy is out you’ll see **Would you like to update?**  
Press **Update** (no surprise refresh). Your ledger stays saved.

## 8. Export
Sidebar → **Export** for CSV / Excel / tax-style downloads.

On **Income & expenditure**, pick the **tax year that matches your imports** (the dropdown shows how many ledger rows each year has). An empty year shows $0.00 and blocks Download Excel until you switch — that is not a blank bug, it means no rows for that year yet.
