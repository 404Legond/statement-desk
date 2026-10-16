import type { Transaction, TransactionType } from "../types";
import styles from "./SpreadsheetColumn.module.css";

type Props = {
  type: TransactionType;
  rows: Transaction[];
  total: number;
  onAddRow?: () => void;
};

function formatMoney(n: number): string {
  return n.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  });
}

export function SpreadsheetColumn({ type, rows, total, onAddRow }: Props) {
  const isIncome = type === "income";
  const title = isIncome ? "Income" : "Expenditures";

  return (
    <section
      className={styles.column}
      aria-label={title}
      data-column={type}
    >
      <header
        className={`${styles.header} ${
          isIncome ? styles.headerIncome : styles.headerExpense
        }`}
      >
        <h2
          className={`${styles.title} ${
            isIncome ? styles.titleIncome : styles.titleExpense
          }`}
        >
          {title}
        </h2>
        <span className={styles.count}>
          {rows.length} {rows.length === 1 ? "row" : "rows"}
        </span>
      </header>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Description</th>
              <th scope="col">Category</th>
              <th scope="col" className={styles.amount}>
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className={styles.empty}>
                  No transactions yet. Import a statement or add a row.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.date}</td>
                  <td>{row.description}</td>
                  <td>{row.category}</td>
                  <td className={styles.amount}>{formatMoney(row.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className={styles.footer}>
        <button type="button" className={styles.addRow} onClick={onAddRow}>
          + Add row
        </button>
        <div>
          <span className={styles.footerLabel}>Total · </span>
          <span className={styles.footerTotal}>{formatMoney(total)}</span>
        </div>
      </div>
    </section>
  );
}
