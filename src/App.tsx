import { useCallback, useEffect, useState } from "react";
import { AppShell, type NavId } from "./app/AppShell";
import { CategoriesPanel } from "./categories/CategoriesPanel";
import { ExportPanel } from "./export/ExportPanel";
import { ImportPanel } from "./import/ImportPanel";
import { Workspace } from "./spreadsheet/Workspace";
import {
  ensureSeeded,
  getLastSavedAt,
  deleteTransaction,
  listTransactions,
  putTransaction,
  touchSaved,
} from "./storage/db";
import type { Transaction } from "./types";
import { sampleTransactions } from "./spreadsheet/sampleData";

function formatSaved(iso: string | null): string {
  if (!iso) return "Not saved yet";
  try {
    const d = new Date(iso);
    return `Saved ${d.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    })}`;
  } catch {
    return "Saved";
  }
}

export default function App() {
  const [nav, setNav] = useState<NavId>("ledger");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [savedRecently, setSavedRecently] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureSeeded();
      const [rows, saved] = await Promise.all([
        listTransactions(),
        getLastSavedAt(),
      ]);
      let initial = rows;
      // First run only: seed clearly-labelled sample rows (account "Sample") so the ledger is never empty.
      if (rows.length === 0 && !localStorage.getItem("sd.sampleSeeded")) {
        initial = sampleTransactions();
        await Promise.all(initial.map((t) => putTransaction(t)));
        localStorage.setItem("sd.sampleSeeded", "1");
      }
      if (!cancelled) {
        setTransactions(initial);
        setLastSavedAt(saved);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const pulseSaved = useCallback((iso: string) => {
    setLastSavedAt(iso);
    setSavedRecently(true);
    const t = window.setTimeout(() => setSavedRecently(false), 1600);
    return () => window.clearTimeout(t);
  }, []);

  // Persist the diff after every grid edit (autosave). Storage role may replace this with a debounced saver.
  const handleChange = useCallback(
    async (next: Transaction[]) => {
      const prev = transactions;
      setTransactions(next);
      const nextIds = new Set(next.map((t) => t.id));
      const prevById = new Map(prev.map((t) => [t.id, t]));
      await Promise.all([
        ...next.filter((t) => prevById.get(t.id) !== t).map((t) => putTransaction(t)),
        ...prev.filter((t) => !nextIds.has(t.id)).map((t) => deleteTransaction(t.id)),
      ]);
      pulseSaved(await touchSaved());
    },
    [transactions, pulseSaved],
  );

  return (
    <AppShell
      active={nav}
      onNavigate={setNav}
      savedLabel={ready ? formatSaved(lastSavedAt) : "Loading…"}
      savedRecently={savedRecently}
      onImportClick={() => setNav("import")}
      onExportClick={() => setNav("export")}
    >
      {nav === "ledger" && (
        <Workspace
          transactions={transactions}
          onChange={handleChange}
        />
      )}
      {nav === "import" && <ImportPanel />}
      {nav === "categories" && <CategoriesPanel />}
      {nav === "export" && <ExportPanel />}
    </AppShell>
  );
}
