#!/usr/bin/env node
/**
 * Statement Desk local CLI — reads a JSON backup (or transactions array) and
 * writes CSV / QuickBooks CSV / JSON. No network. No IndexedDB.
 *
 *   node cli/statement-desk.mjs export --format csv --in backup.json --out ledger.csv
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

function usage() {
  console.log(`Usage:
  statement-desk export --format <csv|qb-csv|json> --in <backup.json> --out <file>
`);
}

function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function loadTxns(path) {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const list = Array.isArray(raw) ? raw : raw.transactions;
  if (!Array.isArray(list)) throw new Error("Input must be a JSON backup with transactions[]");
  return [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

function toCsv(txns) {
  const h = ["Date", "Description", "Amount", "Type", "Category", "Account", "Needs review"];
  const lines = [h.join(",")];
  for (const t of txns) {
    lines.push(
      [t.date, t.description, Number(t.amount).toFixed(2), t.type, t.category, t.account ?? "", t.needsReview ? "yes" : "no"]
        .map(csvEscape)
        .join(","),
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function toQb(txns) {
  const lines = ["Date,Description,Amount"];
  for (const t of txns) {
    const signed = t.type === "income" ? Number(t.amount) : -Number(t.amount);
    lines.push([t.date, csvEscape(t.description), signed.toFixed(2)].join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function parseArgs(argv) {
  const out = { cmd: argv[0], format: "csv", in: null, out: null };
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === "--format") out.format = argv[++i];
    else if (argv[i] === "--in") out.in = argv[++i];
    else if (argv[i] === "--out") out.out = argv[++i];
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.cmd !== "export" || !args.in || !args.out) {
  usage();
  process.exit(1);
}
const txns = loadTxns(resolve(args.in));
let body;
if (args.format === "csv") body = toCsv(txns);
else if (args.format === "qb-csv") body = toQb(txns);
else if (args.format === "json")
  body = JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), app: "statement-desk", transactions: txns }, null, 2);
else {
  console.error("Unsupported CLI format (use csv|qb-csv|json). XLSX/PDF are browser-only for now.");
  process.exit(1);
}
writeFileSync(resolve(args.out), body);
console.log(`Wrote ${args.out} (${txns.length} transactions)`);
