import { formatCents, type Cents } from "../money";
import { candidateCents, type TextCandidate } from "./candidates";

export type BalanceStatus = "ok" | "mismatch" | "unavailable";
export type AccountKind = "asset" | "liability";

export type BalanceCheck = {
  status: BalanceStatus;
  openingCents: Cents | null;
  closingCents: Cents | null;
  netCents: Cents;
  expectedClosingCents: Cents | null;
  deltaCents: Cents | null;
  accountKind: AccountKind;
  message: string;
};

type ActivityRow = Pick<TextCandidate, "amount" | "amountCents" | "type" | "keep" | "transfer">;

function activity(rows: readonly ActivityRow[]): { income: Cents; spend: Cents; charges: Cents; payments: Cents } {
  let income = 0;
  let spend = 0;
  let charges = 0;
  let payments = 0;
  for (const row of rows) {
    if (!row.keep) continue;
    const raw = candidateCents(row);
    const magnitude = Math.abs(raw);
    if (row.transfer) {
      // Bank still sees the payment as money leaving. A card subtracts it from the balance owed.
      payments += magnitude;
      if (row.type === "income") income += raw < 0 ? raw : magnitude;
      else spend += raw < 0 ? raw : magnitude;
      continue;
    }
    if (raw < 0) {
      if (row.type === "income") income += raw;
      else {
        spend += raw;
        charges += raw;
      }
      continue;
    }
    if (row.type === "income") income += raw;
    else {
      spend += raw;
      charges += raw;
    }
  }
  return { income, spend, charges, payments };
}

function evaluate(
  opening: Cents,
  closing: Cents,
  parts: { income: Cents; spend: Cents; charges: Cents; payments: Cents },
  kind: AccountKind,
): BalanceCheck {
  const { income, spend, charges, payments } = parts;
  // Card: opening owed + purchases − transfer payments − refunds.
  const netCents = kind === "asset" ? income - spend : charges - payments - income;
  const expectedClosingCents = opening + netCents;
  const deltaCents = expectedClosingCents - closing;
  const noun = kind === "liability" ? "balance owed" : "balance";
  if (deltaCents === 0) {
    return {
      status: "ok",
      openingCents: opening,
      closingCents: closing,
      netCents,
      expectedClosingCents,
      deltaCents: 0,
      accountKind: kind,
      message: kind === "liability"
        ? `Reconciles as a card. Opening ${noun} ${formatCents(opening)} plus charges minus payments equals closing ${formatCents(closing)}.`
        : `Reconciles. Opening ${formatCents(opening)} plus kept activity equals closing ${formatCents(closing)}.`,
    };
  }
  const direction = deltaCents > 0 ? "over" : "under";
  return {
    status: "mismatch",
    openingCents: opening,
    closingCents: closing,
    netCents,
    expectedClosingCents,
    deltaCents,
    accountKind: kind,
    message: `Out of balance by ${formatCents(Math.abs(deltaCents))} (${direction}) as a ${kind === "liability" ? "card" : "bank account"}. Opening ${formatCents(opening)} implies ${formatCents(expectedClosingCents)}, but the statement closes at ${formatCents(closing)}.`,
  };
}

/**
 * Bank (asset): opening + income − spend.
 * Card (liability): opening owed + charges − payments.
 * `auto` picks whichever kind hits the closing balance, otherwise the preferred kind.
 */
export function checkBalances(args: {
  openingCents: Cents | null;
  closingCents: Cents | null;
  rows: readonly ActivityRow[];
  accountKind?: AccountKind | "auto";
}): BalanceCheck {
  const parts = activity(args.rows);
  const netCents = parts.income - parts.spend;
  const opening = args.openingCents;
  const closing = args.closingCents;
  const hasTransfer = args.rows.some((row) => row.keep !== false && row.transfer);
  const prefer: AccountKind = args.accountKind === "liability" || (args.accountKind !== "asset" && hasTransfer)
    ? "liability"
    : "asset";

  if (opening === null || closing === null) {
    const missing =
      opening === null && closing === null
        ? "This file has no opening or closing balance, so totals cannot be reconciled."
        : opening === null
          ? "No opening balance was found, so the closing balance cannot be checked."
          : "No closing balance was found, so the statement total cannot be checked.";
    return {
      status: "unavailable",
      openingCents: opening,
      closingCents: closing,
      netCents,
      expectedClosingCents: opening === null ? null : opening + (prefer === "asset" ? netCents : parts.charges - parts.payments - parts.income),
      deltaCents: null,
      accountKind: prefer,
      message: missing,
    };
  }

  const asset = evaluate(opening, closing, parts, "asset");
  const liability = evaluate(opening, closing, parts, "liability");
  if (args.accountKind === "asset") return asset;
  if (args.accountKind === "liability") return liability;
  if (hasTransfer && liability.deltaCents === 0) return liability;
  if (asset.deltaCents === 0) return asset;
  if (liability.deltaCents === 0) return liability;
  return prefer === "liability" ? liability : asset;
}
