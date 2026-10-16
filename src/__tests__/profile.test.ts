import { describe, it, expect } from "vitest";
import { initials, firstName, saveProfile, loadProfile } from "../profile/profile";
describe("profile", () => {
  it("initials + first name", () => {
    expect(initials("alex rivera")).toBe("AR");
    expect(initials("")).toBe("");
    expect(firstName("  Alex Rivera ")).toBe("Alex");
  });
  it("persists locally", () => {
    saveProfile({ displayName: "Sam Lee", workspaceName: "Lee Co" });
    expect(loadProfile()).toEqual({ displayName: "Sam Lee", workspaceName: "Lee Co" });
  });
});
