// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../app/AppShell";
import { loadProfile, saveProfile } from "../profile/profile";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("shell chrome", () => {
  it("opens Create straight to its options, with no Apps section or unsaved status", () => {
    render(
      <AppShell active="home" onNavigate={vi.fn()} savedLabel="" savedRecently={false}>
        <p>Workspace</p>
      </AppShell>,
    );
    expect(screen.queryByText("Apps")).toBeNull();
    expect(screen.queryByText(/not saved yet/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    const menu = screen.getByRole("menu", { name: "Create" });
    expect(menu.textContent).not.toMatch(/\bNew\b/);
    expect(screen.getByRole("menuitem", { name: "Import statement" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Add income" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Tax summary" })).toBeTruthy();
  });

  it("opens an account menu from the avatar without touching saved profile data", () => {
    saveProfile({ displayName: "Sam Lee", workspaceName: "Lee Co" });
    render(
      <AppShell active="home" onNavigate={vi.fn()} savedLabel="" savedRecently={false}>
        <p>Workspace</p>
      </AppShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Profile: Sam Lee" }));
    const menu = screen.getByRole("menu", { name: "Account" });
    expect(menu.textContent).toContain("Lee Co");
    expect(menu.textContent).not.toMatch(/private|local only/i);
    expect(screen.getByRole("menuitem", { name: "Profile" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Back up data" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Restore" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Erase all data" })).toBeTruthy();

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Settings" }));

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Account" })).toBeNull();
    expect(loadProfile()).toEqual({ displayName: "Sam Lee", workspaceName: "Lee Co" });

    fireEvent.click(screen.getByRole("button", { name: "Profile: Sam Lee" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Profile" }));
    const name = screen.getByLabelText("Your name") as HTMLInputElement;
    expect(name.value).toBe("Sam Lee");
    expect(screen.getByRole("button", { name: "Erase all data…" })).toBeTruthy();
    expect(loadProfile().displayName).toBe("Sam Lee");
  });
});
