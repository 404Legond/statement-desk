import { useCallback, useEffect, useState } from "react";
import { AppShell, type NavId } from "./app/AppShell";
import { CategoriesPanel } from "./categories/CategoriesPanel";
import { ExportPanel } from "./export/ExportPanel";
import { Home } from "./home/Home";
import { ImportPanel } from "./import/ImportPanel";
import { ClaimWorkspacePage } from "./phone/ClaimWorkspacePage";
import { PhoneUploadPage } from "./phone/PhoneUploadPage";
import { readClaimRoomId, readSendHostId } from "./phone/transfer";
import { Workspace } from "./spreadsheet/Workspace";
import {
  clearDemoTransactions,
  deleteTransaction,
  saveTransaction,
  ensureSeeded,
  listTransactions,
} from "./storage/db";
import type { Transaction } from "./types";

export default function App() {
  const sendHost = readSendHostId();
  const claimRoom = readClaimRoomId();
  const [nav, setNav] = useState<NavId>("home");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [ready, setReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [focusEditId, setFocusEditId] = useState<string | null>(null);

  useEffect(() => {
    if (sendHost || claimRoom) return;
    let cancelled = false;
    (async () => {
      await ensureSeeded();
      // Owner policy: no fake data. Purge any sample rows left by older builds.
      await clearDemoTransactions({ touch: false });
      const rows = await listTransactions();
      if (!cancelled) {
        setTransactions(rows);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sendHost, claimRoom]);

  /** Silent IndexedDB write — no top-bar status chrome. */
  const persist = useCallback(async <T,>(job: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await job();
    } catch {
      return undefined;
    }
  }, []);

  const applyLocal = useCallback(
    (fn: (rows: Transaction[]) => Transaction[]) => setTransactions(fn),
    [],
  );

  const handleUpdate = useCallback(async (t: Transaction) => {
    applyLocal((rows) => rows.map((r) => (r.id === t.id ? t : r)));
    await persist(() => saveTransaction(t));
  }, [applyLocal, persist]);

  const handleAdd = useCallback(async (type: Transaction["type"]) => {
    const d = new Date();
    const now = d.toISOString();
    // Local calendar date — toISOString() is UTC and rolls to tomorrow in the evening.
    const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const t: Transaction = {
      id: crypto.randomUUID(), date: localDate, description: "",
      amount: 0, type, category: "", needsReview: true, createdAt: now, updatedAt: now,
    };
    applyLocal((rows) => [t, ...rows]);
    setFocusEditId(t.id);
    setNav("ledger");
    await persist(() => saveTransaction(t));
  }, [applyLocal, persist]);

  const handleDelete = useCallback(async (ids: string[]) => {
    applyLocal((rows) => rows.filter((r) => !ids.includes(r.id)));
    await persist(async () => {
      for (const id of ids) await deleteTransaction(id);
    });
  }, [applyLocal, persist]);

  const handleMove = useCallback(async (ids: string[]) => {
    const now = new Date().toISOString();
    const moved = transactions.filter((r) => ids.includes(r.id)).map((r) => ({
      ...r, type: r.type === "income" ? "expenditure" as const : "income" as const, updatedAt: now,
    }));
    applyLocal((rows) => rows.map((r) => moved.find((m) => m.id === r.id) ?? r));
    await persist(async () => {
      for (const m of moved) await saveTransaction(m);
    });
  }, [transactions, applyLocal, persist]);

  const goImport = () => setNav("import");

  if (sendHost) {
    return <PhoneUploadPage hostId={sendHost} />;
  }

  if (claimRoom) {
    return <ClaimWorkspacePage roomId={claimRoom} />;
  }

  if (!ready) return null;

  return (
    <AppShell
      active={nav}
      onNavigate={setNav}
      reviewCount={transactions.filter((t) => t.needsReview).length}
      onImportClick={goImport}
      searchQuery={searchQuery}
      onSearchChange={(q) => {
        setSearchQuery(q);
        // Global search filters the real Ledger; jump there when typing elsewhere.
        if (q.trim() && nav !== "ledger") setNav("ledger");
      }}
      onAdd={handleAdd}
    >
      {nav === "home" && (
        <Home
          transactions={transactions}
          onNavigate={setNav}
          onAdd={handleAdd}
        />
      )}
      {nav === "ledger" && (
        <Workspace
          transactions={transactions}
          onAdd={handleAdd}
          onUpdate={handleUpdate}
          onDelete={handleDelete}
          onMove={handleMove}
          onImport={goImport}
          globalQuery={searchQuery}
          focusEditId={focusEditId}
          onFocusEditHandled={() => setFocusEditId(null)}
        />
      )}
      {nav === "import" && <ImportPanel />}
      {nav === "categories" && <CategoriesPanel />}
      {nav === "export" && <ExportPanel />}
    </AppShell>
  );
}
