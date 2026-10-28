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

function activity(rows: readonly Pick<TextCandidate, "amount" | "amountCents" | "type" | "keep">[]): { income: Cents; spend: Cents } {
  let income = 0;
  let spend = 0;
  for (const row of rows) {
    if (!row.keep) continue;
    const raw = candidateCents(row);
    if (raw < 0) {
      // Legacy signed cents stay signed: a negative spend reduces the total.
      if (row.type === "income") income += raw;
      else spend += raw;
      continue;
    }
    if (row.type === "income") income += raw;
    else spend += raw;
  }
  return { income, spend };
}

function evaluate(
  opening: Cents,
  closing: Cents,
  income: Cents,
  spend: Cents,
  kind: AccountKind,
): BalanceCheck {
  const netCents = kind === "asset" ? income - spend : spend - income;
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
  rows: readonly Pick<TextCandidate, "amount" | "amountCents" | "type" | "keep">[];
  accountKind?: AccountKind | "auto";
}): BalanceCheck {
  const { income, spend } = activity(args.rows);
  const netCents = income - spend;
  const opening = args.openingCents;
  const closing = args.closingCents;
  const prefer: AccountKind = args.accountKind === "liability" ? "liability" : "asset";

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
      expectedClosingCents: opening === null ? null : opening + (prefer === "asset" ? netCents : spend - income),
      deltaCents: null,
      accountKind: prefer,
      message: missing,
    };
  }

  const asset = evaluate(opening, closing, income, spend, "asset");
  const liability = evaluate(opening, closing, income, spend, "liability");
  if (args.accountKind === "asset") return asset;
  if (args.accountKind === "liability") return liability;
  if (asset.deltaCents === 0) return asset;
  if (liability.deltaCents === 0) return liability;
  return prefer === "liability" ? liability : asset;
}
