import { describe, it, expect, beforeEach } from "vitest";
import { initials, firstName, saveProfile, loadProfile, DEFAULT_PROFILE } from "../profile/profile";

describe("profile", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("initials + first name", () => {
    expect(initials("alex rivera")).toBe("AR");
    expect(initials("")).toBe("");
    expect(firstName("  Alex Rivera ")).toBe("Alex");
  });

  it("persists name and workspace locally", () => {
    saveProfile({ displayName: "Sam Lee", workspaceName: "Lee Co", avatarDataUrl: "" });
    expect(loadProfile()).toEqual({
      displayName: "Sam Lee",
      workspaceName: "Lee Co",
      avatarDataUrl: "",
    });
  });

  it("persists a small image data URL as avatar", () => {
    const url = "data:image/jpeg;base64,/9j/4AAQ";
    saveProfile({ displayName: "Sam", workspaceName: "", avatarDataUrl: url });
    expect(loadProfile().avatarDataUrl).toBe(url);
  });

  it("rejects non-image avatar payloads", () => {
    saveProfile({
      displayName: "Sam",
      workspaceName: "",
      avatarDataUrl: "javascript:alert(1)",
    });
    expect(loadProfile().avatarDataUrl).toBe("");
  });

  it("defaults when storage empty", () => {
    expect(loadProfile()).toEqual(DEFAULT_PROFILE);
  });
});
