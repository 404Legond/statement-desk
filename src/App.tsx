import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, type NavId } from "./app/AppShell";
import { CategoriesPanel } from "./categories/CategoriesPanel";
import { ExportPanel } from "./export/ExportPanel";
import { Home } from "./home/Home";
import { ImportPanel } from "./import/ImportPanel";
import { Workspace } from "./spreadsheet/Workspace";
import {
  clearDemoTransactions,
  deleteTransactions,
  saveTransaction,
  ensureSeeded,
  getLastSavedAt,
  listCategories,
  listTransactions,
} from "./storage/db";
import { TaxPanel } from "./tax/TaxPanel";
import type { Category, Transaction } from "./types";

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
  const [nav, setNav] = useState<NavId>("home");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [savedRecently, setSavedRecently] = useState(false);
  const [ready, setReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [focusEditId, setFocusEditId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [rows, cats, stored] = await Promise.all([
      listTransactions(),
      listCategories(),
      getLastSavedAt(),
    ]);
    setTransactions(rows);
    setCategories(cats);
    setLastSavedAt(stored ?? (rows.length > 0 ? new Date().toISOString() : null));
    return rows;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureSeeded();
      // Owner policy: no fake data. Purge legacy sample rows left by older builds.
      await clearDemoTransactions({ touch: false });
      if (!cancelled) {
        await reload();
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const [saveState, setSaveState] = useState<"idle" | "saving" | "error">("idle");
  const [pending, setPending] = useState(0);
  const lastJob = useRef<(() => Promise<unknown>) | null>(null);
  const tails = useRef(new Map<string, Promise<unknown>>());

  const enqueue = useCallback(<T,>(key: string, job: () => Promise<T>): Promise<T> => {
    const prev = tails.current.get(key) ?? Promise.resolve();
    const run = prev.then(job, job);
    tails.current.set(key, run.then(() => undefined, () => undefined));
    return run;
  }, []);

  const pulseSaved = useCallback((iso: string) => {
    setSaveState("idle");
    setLastSavedAt(iso);
    setSavedRecently(true);
    const t = window.setTimeout(() => setSavedRecently(false), 1600);
    return () => window.clearTimeout(t);
  }, []);

  /** Run a write with visible Saving… / Save failed state. Failed writes can be retried from the top bar. */
  const track = useCallback(async <T,>(job: () => Promise<T>): Promise<T | undefined> => {
    setPending((n) => n + 1);
    setSaveState("saving");
    try {
      const r = await job();
      return r;
    } catch {
      lastJob.current = job;
      setSaveState("error");
      return undefined;
    } finally {
      setPending((n) => Math.max(0, n - 1));
    }
  }, []);

  const retrySave = useCallback(async () => {
    const job = lastJob.current;
    if (!job) return;
    lastJob.current = null;
    const r = await track(job);
    if (typeof r === "string") pulseSaved(r);
  }, [track, pulseSaved]);

  const applyLocal = useCallback(
    (fn: (rows: Transaction[]) => Transaction[]) => setTransactions(fn),
    [],
  );

  const handleUpdate = useCallback(async (t: Transaction) => {
    applyLocal((rows) => rows.map((r) => (r.id === t.id ? t : r)));
    const iso = await enqueue(t.id, () => track(() => saveTransaction(t)));
    if (iso) pulseSaved(iso);
  }, [applyLocal, pulseSaved, track, enqueue]);

  const handleAdd = useCallback(async (type: Transaction["type"]) => {
    const d = new Date();
    const now = d.toISOString();
    // Local calendar date — toISOString() is UTC and rolls to tomorrow in the evening.
    const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const t: Transaction = {
      id: crypto.randomUUID(), date: localDate, description: "",
      amount: 0, amountCents: 0, type, category: "", needsReview: true, createdAt: now, updatedAt: now,
    };
    applyLocal((rows) => [t, ...rows]);
    setFocusEditId(t.id);
    setNav("ledger");
    const iso = await enqueue(t.id, () => track(() => saveTransaction(t)));
    if (iso) pulseSaved(iso);
  }, [applyLocal, pulseSaved, track, enqueue]);

  const handleDelete = useCallback(async (ids: string[]) => {
    applyLocal((rows) => rows.filter((r) => !ids.includes(r.id)));
    const iso = await enqueue("delete", () => track(() => deleteTransactions(ids)));
    if (iso) pulseSaved(iso);
  }, [applyLocal, pulseSaved, track, enqueue]);

  const handleMove = useCallback(async (ids: string[]) => {
    const now = new Date().toISOString();
    const moved = transactions.filter((r) => ids.includes(r.id)).map((r) => ({
      ...r, type: r.type === "income" ? "expenditure" as const : "income" as const, updatedAt: now,
    }));
    applyLocal((rows) => rows.map((r) => moved.find((m) => m.id === r.id) ?? r));
    const iso = await enqueue("move", () => track(async () => {
      let last = "";
      for (const m of moved) last = await saveTransaction(m);
      return last;
    }));
    if (iso) pulseSaved(iso);
  }, [transactions, applyLocal, pulseSaved, track, enqueue]);

  const goImport = () => setNav("import");

  return (
    <AppShell
      active={nav}
      onNavigate={setNav}
      savedLabel={!ready ? "Loading…"
        : saveState === "error" ? "Save failed"
        : saveState === "saving" || pending > 0 ? (pending > 1 ? `Saving ${pending} changes…` : "Saving…")
        : formatSaved(lastSavedAt)}
      saveState={!ready ? "idle" : saveState === "error" ? "error" : pending > 0 ? "saving" : "idle"}
      onRetrySave={retrySave}
      savedRecently={savedRecently}
      savedOk={ready && !!lastSavedAt}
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
          categories={categories}
          onNavigate={setNav}
          onAdd={handleAdd}
        />
      )}
      {nav === "ledger" && (
        <Workspace
          transactions={transactions}
          categories={categories}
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
      {nav === "import" && <ImportPanel onCommitted={() => void reload()} />}
      {nav === "categories" && <CategoriesPanel onSaved={pulseSaved} onDataChange={() => void reload()} />}
      {nav === "export" && <ExportPanel />}
      {nav === "taxes" && (
        <TaxPanel transactions={transactions} categories={categories} onChanged={() => void reload()} />
      )}
    </AppShell>
  );
}
