import { isNewerBuild, runningVersion, type VersionInfo } from "./appVersion";
import { isUpdateDismissed } from "./sessionRestore";

export type UpdateCheckResult =
  | { status: "current" }
  | { status: "available"; remote: VersionInfo }
  | { status: "error"; message: string };

function versionUrl(): string {
  const base = import.meta.env.BASE_URL || "/";
  const root = base.endsWith("/") ? base : `${base}/`;
  return `${root}version.json`;
}

export async function fetchRemoteVersion(signal?: AbortSignal): Promise<VersionInfo> {
  const res = await fetch(`${versionUrl()}?t=${Date.now()}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok) throw new Error(`version.json ${res.status}`);
  const o = (await res.json()) as { build?: number; version?: string; builtAt?: string };
  const build = Number(o.build);
  if (!Number.isFinite(build) || build < 1) throw new Error("Invalid version.json");
  return {
    build,
    version: String(o.version || "0.0.0"),
    builtAt: typeof o.builtAt === "string" ? o.builtAt : undefined,
  };
}

export async function checkForUpdate(signal?: AbortSignal): Promise<UpdateCheckResult> {
  try {
    const remote = await fetchRemoteVersion(signal);
    const current = runningVersion();
    if (!isNewerBuild(remote, current)) return { status: "current" };
    if (isUpdateDismissed(remote.build)) return { status: "current" };
    return { status: "available", remote };
  } catch (e) {
    return { status: "error", message: (e as Error).message || "Could not check for updates." };
  }
}
