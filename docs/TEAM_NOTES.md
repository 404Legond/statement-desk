
## Export & CLI (feat/export)
Plan: pure in-browser exporters (CSV, QB CSV, JSON, minimal XLSX zip, text PDF) + local Node CLI for csv/qb-csv/json from a JSON backup. No network, no new runtime deps.
Assumptions: amounts are always positive with type distinguishing columns; QB CSV uses signed amounts.
Failure modes: XLSX is uncompressed OOXML (fine for ledgers); PDF is text-only Courier and truncates long lists at 80 lines; CLI cannot read IndexedDB (backup JSON only).
