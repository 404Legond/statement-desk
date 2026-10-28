// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../app/AppShell";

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
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    const menu = screen.getByRole("menu", { name: "Create" });
    expect(menu.textContent).not.toMatch(/\bNew\b/);
    expect(screen.getByRole("menuitem", { name: "Import statement" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Add income" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Tax summary" })).toBeTruthy();
  });
});
