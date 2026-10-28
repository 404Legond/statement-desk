import { mkdirSync, writeFileSync } from "node:fs";
import { DEFAULT_CATEGORIES } from "../src/categories/defaults";
import { toTaxStatementXlsx } from "../src/reports/taxExport";
import type { Transaction } from "../src/types";

const rows: Transaction[] = [
  {
    id: "1",
    date: "2026-01-10",
    description: "Job payment",
    amount: 7181.5,
    type: "income",
    category: "income",
    needsReview: false,
    createdAt: "2026-01-10T00:00:00.000Z",
    updatedAt: "2026-01-10T00:00:00.000Z",
  },
  {
    id: "2",
    date: "2026-02-01",
    description: "HOME DEPOT",
    amount: 1213.52,
    type: "expenditure",
    category: "supplies-and-materials",
    needsReview: false,
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  },
  {
    id: "3",
    date: "2026-03-01",
    description: "Misc tools",
    amount: 5813.08,
    type: "expenditure",
    category: "other-business-expenses",
    needsReview: false,
    createdAt: "2026-03-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
  },
];

const bytes = toTaxStatementXlsx(rows, 2026, DEFAULT_CATEGORIES);
mkdirSync("/opt/cursor/artifacts", { recursive: true });
writeFileSync("/opt/cursor/artifacts/income-expenditure-2026-sample.xlsx", bytes);
console.log(`wrote ${bytes.length} bytes`);
