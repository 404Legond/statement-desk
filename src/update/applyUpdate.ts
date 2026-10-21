import type { VersionInfo } from "./appVersion";
import { saveSessionSnapshot } from "./sessionRestore";

export type ApplyUpdateOpts = {
  remote: VersionInfo;
  nav?: string;
  searchQuery?: string;
  /** Optional flush for in-flight IndexedDB writes. */
  flush?: () => Promise<void>;
};

/**
 * Save UI session (ledger already lives in IndexedDB), clear caches, then load the new build.
 * One intentional navigation — never auto-refresh in the background.
 */
export async function applyUpdate(opts: ApplyUpdateOpts): Promise<void> {
  const { remote, nav, searchQuery, flush } = opts;
  try {
    await flush?.();
  } catch {
    /* still proceed — IndexedDB rows are already durable */
  }

  saveSessionSnapshot({
    nav,
    searchQuery,
    fromBuild: Number(import.meta.env.VITE_APP_BUILD || "0") || undefined,
    toBuild: remote.build,
  });

  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    /* ignore */
  }

  const u = new URL(window.location.href);
  // Drop transfer deep-links; keep relay if present for ongoing phone flows.
  u.searchParams.delete("send");
  u.searchParams.delete("claim");
  u.searchParams.set("_sd", String(remote.build));
  window.location.replace(u.toString());
}

/** Strip the one-shot cache-bust param after a successful update load. */
export function cleanUpdateQuery(): void {
  try {
    const u = new URL(window.location.href);
    if (!u.searchParams.has("_sd")) return;
    u.searchParams.delete("_sd");
    window.history.replaceState({}, "", u.pathname + u.search + u.hash);
  } catch {
    /* ignore */
  }
}
