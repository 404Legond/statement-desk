/** Persist where you left off so a refresh shows previous work immediately. */

import type { NavId } from "../app/AppShell";

const KEY = "sd-workspace-session";

export type WorkspaceSession = {
  nav: NavId;
  searchQuery: string;
  updatedAt: string;
};

const NAVS: NavId[] = ["home", "ledger", "import", "categories", "export"];

export function loadWorkspaceSession(): WorkspaceSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<WorkspaceSession>;
    if (!o.nav || !NAVS.includes(o.nav)) return null;
    return {
      nav: o.nav,
      searchQuery: typeof o.searchQuery === "string" ? o.searchQuery : "",
      updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveWorkspaceSession(nav: NavId, searchQuery: string): void {
  try {
    const payload: WorkspaceSession = {
      nav,
      searchQuery,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* private mode */
  }
}
