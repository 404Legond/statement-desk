import type { Cents } from "../money";
import { formatCents } from "../money";
import { candidateCents, type TextCandidate } from "./candidates";

export type BalanceStatus = "ok" | "mismatch" | "unavailable";

export type BalanceCheck = {
  status: BalanceStatus;
  openingCents: Cents | null;
  closingCents: Cents | null;
  netCents: Cents;
  expectedClosingCents: Cents | null;
  deltaCents: Cents | null;
  message: string;
};

/** opening + kept income − kept spend, compared with the statement closing balance. */
export function checkBalances(args: {
  openingCents: Cents | null;
  closingCents: Cents | null;
  rows: readonly Pick<TextCandidate, "amount" | "amountCents" | "type" | "keep">[];
}): BalanceCheck {
  let income = 0;
  let spend = 0;
  for (const row of args.rows) {
    if (!row.keep) continue;
    const cents = candidateCents(row);
    if (row.type === "income") income += cents;
    else spend += cents;
  }
  const netCents = income - spend;
  const opening = args.openingCents;
  const closing = args.closingCents;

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
      expectedClosingCents: opening === null ? null : opening + netCents,
      deltaCents: null,
      message: missing,
    };
  }

  const expectedClosingCents = opening + netCents;
  const deltaCents = expectedClosingCents - closing;
  if (deltaCents === 0) {
    return {
      status: "ok",
      openingCents: opening,
      closingCents: closing,
      netCents,
      expectedClosingCents,
      deltaCents: 0,
      message: `Reconciles. Opening ${formatCents(opening)} plus kept activity equals closing ${formatCents(closing)}.`,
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
    message: `Out of balance by ${formatCents(Math.abs(deltaCents))} (${direction}). Opening ${formatCents(opening)} plus kept activity implies ${formatCents(expectedClosingCents)}, but the statement closes at ${formatCents(closing)}.`,
  };
}
