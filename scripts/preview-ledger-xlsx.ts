import { mkdirSync, writeFileSync } from "node:fs";
import { buildPdfSummaryLines, toXlsx } from "../src/export/formats";
import type { Transaction } from "../src/types";

const rows: Transaction[] = [
  { id: "1", date: "2026-03-01", description: "SHELL", amount: 40, type: "expenditure", category: "vehicle-business-mileage", needsReview: false, createdAt: "", updatedAt: "" },
  { id: "2", date: "2026-03-02", description: "META ADS", amount: 100, type: "expenditure", category: "advertising", needsReview: false, createdAt: "", updatedAt: "" },
  { id: "3", date: "2026-03-03", description: "GEICO", amount: 80, type: "expenditure", category: "insurance-and-licenses", needsReview: false, createdAt: "", updatedAt: "" },
  { id: "4", date: "2026-03-04", description: "VERIZON", amount: 50, type: "expenditure", category: "phone-and-internet", needsReview: false, createdAt: "", updatedAt: "" },
  { id: "5", date: "2026-03-05", description: "Client", amount: 500, type: "income", category: "income", needsReview: false, createdAt: "", updatedAt: "" },
];
mkdirSync("/opt/cursor/artifacts", { recursive: true });
writeFileSync("/opt/cursor/artifacts/ledger-by-category-sample.xlsx", toXlsx(rows));
writeFileSync("/opt/cursor/artifacts/ledger-pdf-summary-sample.txt", buildPdfSummaryLines(rows).join("\n"));
console.log("ok", buildPdfSummaryLines(rows).slice(0, 20).join(" | "));
