import { useCallback, useEffect, useState } from "react";
import { AppShell, type NavId } from "./app/AppShell";
import { CategoriesPanel } from "./categories/CategoriesPanel";
import { ExportPanel } from "./export/ExportPanel";
import { ImportPanel } from "./import/ImportPanel";
import { Workspace } from "./spreadsheet/Workspace";
import {
  ensureSeeded,
  getLastSavedAt,
  listTransactions,
} from "./storage/db";
import type { Transaction } from "./types";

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
      if (!cancelled) {
        setTransactions(rows);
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

  // Placeholder add-row until editable grid lands — keeps UI wired.
  const handleAdd = useCallback(
    async (type: Transaction["type"]) => {
      // Intentionally no-op write until CRUD is implemented; pulse UX only.
      void type;
      void pulseSaved;
    },
    [pulseSaved],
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
          onAddIncome={() => handleAdd("income")}
          onAddExpenditure={() => handleAdd("expenditure")}
        />
      )}
      {nav === "import" && <ImportPanel />}
      {nav === "categories" && <CategoriesPanel />}
      {nav === "export" && <ExportPanel />}
    </AppShell>
  );
}
