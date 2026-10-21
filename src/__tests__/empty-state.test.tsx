// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Home } from "../home/Home";
import { Workspace } from "../spreadsheet/Workspace";
import type { Transaction } from "../types";

afterEach(cleanup);

const fixture: Transaction = {
  id: "t1", date: "2026-10-01", description: "Paycheck", amount: 1200, type: "income",
  category: "Paycheck", needsReview: false, createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z",
};

const blank: Transaction = {
  id: "b1", date: "2026-10-15", description: "New transaction", amount: 0, type: "expenditure",
  category: "", needsReview: true, createdAt: "2026-10-15T00:00:00Z", updatedAt: "2026-10-15T00:00:00Z",
};

describe("empty DB — no demo data", () => {
  it("Home shows onboarding CTAs and no money figures", () => {
    const { container } = render(<Home transactions={[]} onNavigate={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getByText("Bring in your first statement")).toBeTruthy();
    expect(screen.getByText("Get started")).toBeTruthy();
    expect(screen.getByText(/Cash flow by month will chart here/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/\$\d/);
    expect(container.textContent).not.toMatch(/sample/i);
    expect(screen.queryByText("Quick actions")).toBeNull();
    expect(screen.queryByText("New")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Import statement" }).length).toBeGreaterThan(0);
    expect(screen.queryByText("Private by design")).toBeNull();
    expect(screen.getByText(/No transactions yet/)).toBeTruthy();
  });
  it("Home treats orphan blank Add-rows as empty (no charts / review queue)", () => {
    const blanks: Transaction[] = [
      blank,
      { ...blank, id: "b2", description: "" },
      { ...blank, id: "b3", description: "NEW TRANSACTION" },
      { ...blank, id: "b4" },
      { ...blank, id: "b5" },
    ];
    const { container } = render(<Home transactions={blanks} onNavigate={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getByText("Bring in your first statement")).toBeTruthy();
    expect(screen.queryByText("Activity feed")).toBeNull();
    // Empty shell may show a Recent transactions table frame — never live money rows
    expect(screen.queryByText("For review")).toBeTruthy();
    expect(container.textContent).not.toMatch(/\$\d/);
    expect(container.textContent).not.toMatch(/All transactions look categorized/);
    expect(container.textContent).not.toMatch(/Paycheck/);
  });
  it("Ledger shows two empty panels with CTAs", () => {
    render(<Workspace transactions={[]} onAdd={vi.fn()} onUpdate={vi.fn()} onDelete={vi.fn()} onMove={vi.fn()} onImport={vi.fn()} />);
    expect(screen.getAllByText("No transactions yet")).toHaveLength(2);
    expect(screen.getByText("Add income")).toBeTruthy();
    expect(screen.getByText("Add expense")).toBeTruthy();
  });
  it("Home renders dashboard from explicit fixtures", () => {
    render(<Home transactions={[fixture]} onNavigate={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.queryByText("Bring in your first statement")).toBeNull();
    expect(screen.getAllByText("Paycheck").length).toBeGreaterThan(0);
  });
  it("Home shows dashboard when a real $0 adjustment exists beside blanks", () => {
    const adjustment: Transaction = {
      ...blank, id: "adj", description: "ADJUSTMENT", amount: 0, needsReview: false, category: "Transfers",
    };
    render(<Home transactions={[blank, adjustment]} onNavigate={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.queryByText("Bring in your first statement")).toBeNull();
    expect(screen.getByText("Activity feed")).toBeTruthy();
    expect(screen.getAllByText("ADJUSTMENT").length).toBeGreaterThan(0);
  });
});
