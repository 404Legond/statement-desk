import { describe, expect, it, beforeEach } from "vitest";
import { formatUpdateLabel, isNewerBuild, type VersionInfo } from "../update/appVersion";
import {
  dismissUpdate,
  isUpdateDismissed,
  saveSessionSnapshot,
  takeSessionSnapshot,
} from "../update/sessionRestore";

describe("ordered builds", () => {
  it("compares builds in ascending order", () => {
    const a: VersionInfo = { build: 11, version: "0.1.0" };
    const b: VersionInfo = { build: 12, version: "0.2.0" };
    expect(isNewerBuild(b, a)).toBe(true);
    expect(isNewerBuild(a, b)).toBe(false);
    expect(isNewerBuild(a, a)).toBe(false);
  });

  it("formats the prompt label", () => {
    expect(formatUpdateLabel({ build: 12, version: "0.2.0" })).toBe("Update #12 · v0.2.0");
  });
});

describe("session restore around update", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("saves and consumes a one-shot session snapshot", () => {
    saveSessionSnapshot({ nav: "import", searchQuery: "zelle", toBuild: 12 });
    const snap = takeSessionSnapshot();
    expect(snap?.nav).toBe("import");
    expect(snap?.searchQuery).toBe("zelle");
    expect(snap?.toBuild).toBe(12);
    expect(takeSessionSnapshot()).toBeNull();
  });

  it("dismisses a build until a newer one appears", () => {
    dismissUpdate(12);
    expect(isUpdateDismissed(12)).toBe(true);
    expect(isUpdateDismissed(11)).toBe(true);
    expect(isUpdateDismissed(13)).toBe(false);
  });
});
