/** Debounced autosave queue with a status the top bar can show ("Saving…", "Saved", "Save failed"). */
export type SaveStatus = "idle" | "saving" | "saved" | "error";

export function createAutosave(opts: { delayMs?: number; onStatus?: (s: SaveStatus, at?: string) => void } = {}) {
  const delay = opts.delayMs ?? 300;
  const pending = new Map<string, () => Promise<void>>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> = Promise.resolve();
  const emit = (s: SaveStatus, at?: string) => opts.onStatus?.(s, at);

  async function flush(): Promise<void> {
    if (timer) { clearTimeout(timer); timer = null; }
    const jobs = [...pending.values()];
    pending.clear();
    if (!jobs.length) return running;
    emit("saving");
    running = running.then(async () => {
      try {
        for (const j of jobs) await j();
        emit("saved", new Date().toISOString());
      } catch {
        emit("error");
      }
    });
    return running;
  }

  return {
    /** Queue a write. A later write with the same key replaces an earlier unsaved one. */
    schedule(key: string, job: () => Promise<void>) {
      pending.set(key, job);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void flush(), delay);
    },
    flush,
    get pendingCount() { return pending.size; },
  };
}
