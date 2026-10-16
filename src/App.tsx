import { useCallback, useEffect, useState } from "react";
import { AppShell, type NavId } from "./app/AppShell";
import { CategoriesPanel } from "./categories/CategoriesPanel";
import { ExportPanel } from "./export/ExportPanel";
import { ImportPanel } from "./import/ImportPanel";
import { Workspace } from "./spreadsheet/Workspace";
import { buildDemoTransactions } from "./seed/demo";
import {
  clearDemoTransactions,
  deleteTransaction,
  saveTransaction,
  seedDemoIfEmpty,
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
      const seeded = await seedDemoIfEmpty(() => buildDemoTransactions());
      const [rows, stored] = await Promise.all([
        listTransactions(),
        getLastSavedAt(),
      ]);
      if (!cancelled) {
        setTransactions(rows);
        // Seed writes (or any rows already persisted) count as a successful save.
        const saved = stored ?? (seeded || rows.length > 0 ? new Date().toISOString() : null);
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

  const applyLocal = useCallback(
    (fn: (rows: Transaction[]) => Transaction[]) => setTransactions(fn),
    [],
  );

  const handleUpdate = useCallback(async (t: Transaction) => {
    applyLocal((rows) => rows.map((r) => (r.id === t.id ? t : r)));
    pulseSaved(await saveTransaction(t));
  }, [applyLocal, pulseSaved]);

  const handleAdd = useCallback(async (type: Transaction["type"]) => {
    const now = new Date().toISOString();
    const t: Transaction = {
      id: crypto.randomUUID(), date: now.slice(0, 10), description: "New transaction",
      amount: 0, type, category: "", needsReview: true, createdAt: now, updatedAt: now,
    };
    applyLocal((rows) => [t, ...rows]);
    pulseSaved(await saveTransaction(t));
  }, [applyLocal, pulseSaved]);

  const handleDelete = useCallback(async (ids: string[]) => {
    applyLocal((rows) => rows.filter((r) => !ids.includes(r.id)));
    let iso = "";
    for (const id of ids) iso = await deleteTransaction(id);
    if (iso) pulseSaved(iso);
  }, [applyLocal, pulseSaved]);

  const handleMove = useCallback(async (ids: string[]) => {
    const now = new Date().toISOString();
    const moved = transactions.filter((r) => ids.includes(r.id)).map((r) => ({
      ...r, type: r.type === "income" ? "expenditure" as const : "income" as const, updatedAt: now,
    }));
    applyLocal((rows) => rows.map((r) => moved.find((m) => m.id === r.id) ?? r));
    let iso = "";
    for (const m of moved) iso = await saveTransaction(m);
    if (iso) pulseSaved(iso);
  }, [transactions, applyLocal, pulseSaved]);

  const handleClearDemo = useCallback(async () => {
    applyLocal((rows) => rows.filter((r) => !r.demo));
    pulseSaved(await clearDemoTransactions());
  }, [applyLocal, pulseSaved]);

  return (
    <AppShell
      active={nav}
      onNavigate={setNav}
      savedLabel={ready ? formatSaved(lastSavedAt) : "Loading…"}
      savedRecently={savedRecently}
      savedOk={ready && !!lastSavedAt}
      reviewCount={transactions.filter((t) => t.needsReview).length}
      onImportClick={() => setNav("import")}
      onExportClick={() => setNav("export")}
    >
      {nav === "ledger" && (
        <Workspace
          transactions={transactions}
          onAdd={handleAdd}
          onUpdate={handleUpdate}
          onDelete={handleDelete}
          onMove={handleMove}
          onClearDemo={handleClearDemo}
        />
      )}
      {nav === "import" && <ImportPanel />}
      {nav === "categories" && <CategoriesPanel />}
      {nav === "export" && <ExportPanel />}
    </AppShell>
  );
}
