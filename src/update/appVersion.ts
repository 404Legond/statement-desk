/** Running build (ordered integer) and display version string. */

export type VersionInfo = {
  build: number;
  version: string;
  builtAt?: string;
};

export function runningVersion(): VersionInfo {
  const build = Number(import.meta.env.VITE_APP_BUILD || "0");
  const version = String(import.meta.env.VITE_APP_VERSION || "0.0.0");
  return {
    build: Number.isFinite(build) ? build : 0,
    version,
  };
}

/** True when remote is a strictly newer ordered build. */
export function isNewerBuild(remote: VersionInfo, current: VersionInfo = runningVersion()): boolean {
  return remote.build > current.build;
}

export function formatUpdateLabel(info: VersionInfo): string {
  return `Update #${info.build} · v${info.version}`;
}
