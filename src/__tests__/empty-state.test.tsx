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

describe("empty DB — no demo data", () => {
  it("Home shows onboarding CTAs and no money figures", () => {
    const { container } = render(<Home transactions={[]} onNavigate={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getByText("Bring in your first statement")).toBeTruthy();
    expect(screen.getByText("Import a statement to see cash flow by month.")).toBeTruthy();
    expect(container.textContent).not.toMatch(/\$\d/);
    expect(container.textContent).not.toMatch(/sample/i);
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
});
