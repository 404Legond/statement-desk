import { afterEach, describe, expect, it, vi } from "vitest";
import { explainRelayFailure, relayEnabled } from "../phone/relay";

describe("relay errors", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("turns Failed to fetch into an actionable relay message", () => {
    const msg = explainRelayFailure(new TypeError("Failed to fetch"));
    expect(msg.toLowerCase()).toContain("phone relay");
    expect(msg.toLowerCase()).not.toBe("failed to fetch");
  });

  it("keeps non-network errors intact", () => {
    expect(explainRelayFailure(new Error("Room already has a file."))).toBe(
      "Room already has a file.",
    );
  });

  it("reports relay disabled when no env or query", () => {
    vi.stubGlobal("window", {
      location: { search: "" },
    });
    expect(relayEnabled()).toBe(false);
  });
});
