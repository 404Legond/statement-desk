/** Save / restore UI session around an intentional update reload. Ledger stays in IndexedDB. */

const KEY = "sd-update-session";

export type SessionSnapshot = {
  nav?: string;
  searchQuery?: string;
  fromBuild?: number;
  toBuild?: number;
  savedAt: string;
};

export function saveSessionSnapshot(snap: Omit<SessionSnapshot, "savedAt">): void {
  try {
    const payload: SessionSnapshot = { ...snap, savedAt: new Date().toISOString() };
    sessionStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* private mode */
  }
}

export function takeSessionSnapshot(): SessionSnapshot | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const o = JSON.parse(raw) as SessionSnapshot;
    return o && typeof o === "object" ? o : null;
  } catch {
    return null;
  }
}

const DISMISS_KEY = "sd-update-dismissed-build";

export function dismissUpdate(build: number): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(build));
  } catch {
    /* ignore */
  }
}

export function isUpdateDismissed(build: number): boolean {
  try {
    return Number(localStorage.getItem(DISMISS_KEY) || "0") >= build;
  } catch {
    return false;
  }
}
