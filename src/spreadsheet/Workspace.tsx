import { useMemo } from "react";
import type { Transaction } from "../types";
import { SpreadsheetColumn } from "./SpreadsheetColumn";
import styles from "./Workspace.module.css";

type Props = {
  transactions: Transaction[];
  onAddIncome?: () => void;
  onAddExpenditure?: () => void;
};

function formatMoney(n: number): string {
  return n.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  });
}

export function Workspace({
  transactions,
  onAddIncome,
  onAddExpenditure,
}: Props) {
  const income = useMemo(
    () => transactions.filter((t) => t.type === "income"),
    [transactions],
  );
  const expenditures = useMemo(
    () => transactions.filter((t) => t.type === "expenditure"),
    [transactions],
  );
  const incomeTotal = useMemo(
    () => income.reduce((s, t) => s + t.amount, 0),
    [income],
  );
  const expenseTotal = useMemo(
    () => expenditures.reduce((s, t) => s + t.amount, 0),
    [expenditures],
  );
  const net = incomeTotal - expenseTotal;

  return (
    <div className={styles.workspace}>
      <div className={styles.grid}>
        <SpreadsheetColumn
          type="income"
          rows={income}
          total={incomeTotal}
          onAddRow={onAddIncome}
        />
        <SpreadsheetColumn
          type="expenditure"
          rows={expenditures}
          total={expenseTotal}
          onAddRow={onAddExpenditure}
        />
      </div>

      <footer className={styles.summary} aria-live="polite">
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>Total income</span>
          <span className={styles.summaryValue}>{formatMoney(incomeTotal)}</span>
        </div>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>Total expenditures</span>
          <span className={styles.summaryValue}>{formatMoney(expenseTotal)}</span>
        </div>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>Net cash flow</span>
          <span
            className={`${styles.summaryValue} ${
              net >= 0 ? styles.netPositive : styles.netNegative
            }`}
          >
            {formatMoney(net)}
          </span>
        </div>
      </footer>
    </div>
  );
}
