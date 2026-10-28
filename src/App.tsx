import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell, type NavId } from "./app/AppShell";
import { CategoriesPanel } from "./categories/CategoriesPanel";
import { ExportPanel } from "./export/ExportPanel";
import { Home } from "./home/Home";
import { ImportPanel } from "./import/ImportPanel";
import { ClaimWorkspacePage } from "./phone/ClaimWorkspacePage";
import { PhoneUploadPage } from "./phone/PhoneUploadPage";
import { readClaimRoomId, readSendHostId } from "./phone/transfer";
import { Workspace } from "./spreadsheet/Workspace";
import { createAutosave, type SaveStatus } from "./storage/autosave";
import {
  clearDemoTransactions,
  deleteTransaction,
  saveTransaction,
  ensureSeeded,
  getLastSavedAt,
  listTransactions,
} from "./storage/db";
import { loadWorkspaceSession, saveWorkspaceSession } from "./storage/workspaceSession";
import type { Transaction } from "./types";
import { cleanUpdateQuery } from "./update/applyUpdate";
import { takeSessionSnapshot } from "./update/sessionRestore";
import { UpdatePrompt } from "./update/UpdatePrompt";

const NAV_IDS: NavId[] = ["home", "ledger", "import", "categories", "export"];

function restoreNav(raw: string | undefined): NavId | null {
  return raw && (NAV_IDS as string[]).includes(raw) ? (raw as NavId) : null;
}

function bootSession(): { nav: NavId; searchQuery: string } {
  // One-shot update snapshot wins once, then falls back to last workspace session.
  let snap: ReturnType<typeof takeSessionSnapshot> = null;
  try {
    snap = takeSessionSnapshot();
  } catch {
    snap = null;
  }
  const fromUpdate = restoreNav(snap?.nav);
  if (fromUpdate) {
    return {
      nav: fromUpdate,
      searchQuery: typeof snap?.searchQuery === "string" ? snap.searchQuery : "",
    };
  }
  const ws = loadWorkspaceSession();
  return {
    nav: ws?.nav ?? "home",
    searchQuery: ws?.searchQuery ?? "",
  };
}

const BOOT = bootSession();

export default function App() {
  const sendHost = readSendHostId();
  const claimRoom = readClaimRoomId();
  const [nav, setNav] = useState<NavId>(BOOT.nav);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [ready, setReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState(BOOT.searchQuery);
  const [focusEditId, setFocusEditId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const autosave = useMemo(
    () =>
      createAutosave({
        delayMs: 280,
        onStatus: (s, at) => {
          setSaveStatus(s);
          if (at) setLastSavedAt(at);
        },
      }),
    [],
  );
  const autosaveRef = useRef(autosave);
  autosaveRef.current = autosave;

  useEffect(() => {
    cleanUpdateQuery();
  }, []);

  useEffect(() => {
    saveWorkspaceSession(nav, searchQuery);
  }, [nav, searchQuery]);

  // Flush pending ledger writes before the tab goes away so a hard refresh
  // doesn’t drop the last edits sitting in the autosave debounce queue.
  useEffect(() => {
    const flush = () => {
      void autosaveRef.current.flush();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const refreshLedger = useCallback(async () => {
    const rows = await listTransactions();
    setTransactions(rows);
    const at = await getLastSavedAt();
    if (at) setLastSavedAt(at);
    return rows;
  }, []);

  useEffect(() => {
    if (sendHost || claimRoom) return;
    let cancelled = false;
    (async () => {
      await ensureSeeded();
      await clearDemoTransactions({ touch: false });
      const rows = await listTransactions();
      const at = await getLastSavedAt();
      if (!cancelled) {
        setTransactions(rows);
        if (at) {
          setLastSavedAt(at);
          setSaveStatus("saved");
        }
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sendHost, claimRoom]);

  const persist = useCallback(
    (key: string, job: () => Promise<void>) => {
      autosaveRef.current.schedule(key, job);
    },
    [],
  );

  const applyLocal = useCallback(
    (fn: (rows: Transaction[]) => Transaction[]) => setTransactions(fn),
    [],
  );

  const handleUpdate = useCallback(
    (t: Transaction) => {
      applyLocal((rows) => rows.map((r) => (r.id === t.id ? t : r)));
      persist(`tx:${t.id}`, async () => {
        await saveTransaction(t);
      });
    },
    [applyLocal, persist],
  );

  const handleAdd = useCallback(
    (type: Transaction["type"]) => {
      const d = new Date();
      const now = d.toISOString();
      const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const t: Transaction = {
        id: crypto.randomUUID(),
        date: localDate,
        description: "",
        amount: 0,
        type,
        category: "",
        needsReview: true,
        createdAt: now,
        updatedAt: now,
      };
      applyLocal((rows) => [t, ...rows]);
      setFocusEditId(t.id);
      setNav("ledger");
      persist(`tx:${t.id}`, async () => {
        await saveTransaction(t);
      });
    },
    [applyLocal, persist],
  );

  const handleDelete = useCallback(
    (ids: string[]) => {
      applyLocal((rows) => rows.filter((r) => !ids.includes(r.id)));
      persist(`del:${ids.join(",")}`, async () => {
        for (const id of ids) await deleteTransaction(id);
      });
    },
    [applyLocal, persist],
  );

  const handleMove = useCallback(
    (ids: string[]) => {
      const now = new Date().toISOString();
      const moved = transactions
        .filter((r) => ids.includes(r.id))
        .map((r) => ({
          ...r,
          type: r.type === "income" ? ("expenditure" as const) : ("income" as const),
          updatedAt: now,
        }));
      applyLocal((rows) => rows.map((r) => moved.find((m) => m.id === r.id) ?? r));
      persist(`move:${ids.join(",")}`, async () => {
        for (const m of moved) await saveTransaction(m);
      });
    },
    [transactions, applyLocal, persist],
  );

  const goImport = () => setNav("import");

  const onImportConfirmed = useCallback(async () => {
    await autosaveRef.current.flush();
    await refreshLedger();
    setSaveStatus("saved");
    setNav("ledger");
  }, [refreshLedger]);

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
        if (q.trim() && nav !== "ledger") setNav("ledger");
      }}
      onAdd={handleAdd}
      saveStatus={saveStatus}
      lastSavedAt={lastSavedAt}
      onSaveRetry={() => void autosaveRef.current.flush()}
    >
      {nav === "home" && (
        <Home
          transactions={transactions}
          onNavigate={setNav}
          onAdd={handleAdd}
          lastSavedAt={lastSavedAt}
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
      {nav === "import" && <ImportPanel onConfirmed={() => void onImportConfirmed()} />}
      {nav === "categories" && <CategoriesPanel />}
      {nav === "export" && <ExportPanel />}
      <UpdatePrompt
        nav={nav}
        searchQuery={searchQuery}
        flush={() => autosaveRef.current.flush()}
      />
    </AppShell>
  );
}
