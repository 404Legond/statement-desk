import { describe, expect, it, beforeEach } from "vitest";
import { loadWorkspaceSession, saveWorkspaceSession } from "../storage/workspaceSession";

describe("workspace session", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("remembers the last screen so previous work is one click away", () => {
    saveWorkspaceSession("ledger", "zelle");
    expect(loadWorkspaceSession()).toEqual({
      nav: "ledger",
      searchQuery: "zelle",
      updatedAt: expect.any(String),
    });
  });

  it("rejects unknown nav ids", () => {
    localStorage.setItem("sd-workspace-session", JSON.stringify({ nav: "nope", searchQuery: "" }));
    expect(loadWorkspaceSession()).toBeNull();
  });
});
