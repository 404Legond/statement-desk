// @vitest-environment jsdom
import { describe, expect, it, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { ImportPanel } from "../import/ImportPanel";

vi.mock("../storage/db", () => ({
  putStatement: vi.fn(async () => undefined),
  deleteStatement: vi.fn(async () => undefined),
  updateStatementRetained: vi.fn(async () => undefined),
  upsertTransactions: vi.fn(async () => "ok"),
  listTransactions: vi.fn(async () => []),
  listDeletedImportKeys: vi.fn(async () => []),
  getKeepOriginals: vi.fn(async () => false),
}));

vi.mock("../import/extractPdfText", () => ({
  extractPdfText: vi.fn(async () => ({ pageCount: 1, pages: [], fullText: "" })),
  parseStatementText: vi.fn(() => ({ candidates: [], openingCents: null, closingCents: null, warnings: [] })),
  candidatesFromText: vi.fn(() => []),
  markDuplicates: vi.fn((rows: unknown[]) => rows),
}));

afterEach(cleanup);

describe("ImportPanel — guided local import", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("starts with honest empty extract table and disabled Process", () => {
    render(<ImportPanel />);
    expect(screen.getByText("How import works")).toBeTruthy();
    expect(screen.getByText(/Private on this device/)).toBeTruthy();
    expect(screen.getAllByText(/Leaves device/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: /Choose file/i })).toBeTruthy();
    expect(screen.getByLabelText(/What you need/i)).toBeTruthy();
    expect(screen.getByText(/pdf\.js reads text on this device/i)).toBeTruthy();
    expect(screen.getByText(/Only kept rows reach the ledger/i)).toBeTruthy();
    const btn = screen.getByRole("button", { name: /Process statement/i }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(document.body.textContent).not.toMatch(/\$\d/);
  });

  it("stores a PDF selection and Process shows empty extract without inventing rows", async () => {
    const { putStatement } = await import("../storage/db");
    render(<ImportPanel />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["%PDF-fake"], "chase-oct.pdf", { type: "application/pdf" });
    if (typeof file.arrayBuffer !== "function") {
      Object.defineProperty(file, "arrayBuffer", {
        value: async () => new TextEncoder().encode("%PDF-fake").buffer,
      });
    }
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(putStatement).toHaveBeenCalled());
    expect(screen.getByText("chase-oct.pdf")).toBeTruthy();
    const btn = screen.getByRole("button", { name: /Process statement/i }) as HTMLButtonElement;
    await waitFor(() => expect(btn.disabled).toBe(false));
    fireEvent.click(btn);
    await waitFor(() =>
      expect(screen.getByText(/no date\+amount lines were detected/i)).toBeTruthy(),
    );
    expect(screen.getByText("No rows to review yet")).toBeTruthy();
    expect(screen.getByText("chase-oct.pdf")).toBeTruthy();
    const confirm = screen.getByRole("button", { name: /Confirm/i }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
  });
});

describe("ImportPanel — review bulk + validation", () => {
  it("bulk keep, totals, and blank description blocks confirm", async () => {
    const mod = await import("../import/extractPdfText");
    (mod.parseStatementText as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({
      candidates: [
        { key: "a", date: "2026-10-01", description: "Coffee", amount: 4.5, amountCents: 450, type: "expenditure", confidence: "low", keep: true },
        { key: "b", date: "2026-10-02", description: "Pay", amount: 100, amountCents: 10000, type: "income", confidence: "low", keep: false, duplicate: true },
      ],
      openingCents: null,
      closingCents: null,
      warnings: [],
    });
    render(<ImportPanel />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["%PDF"], "s.pdf", { type: "application/pdf" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(4) });
    fireEvent.change(input, { target: { files: [file] } });
    const btn = (await screen.findByRole("button", { name: /Process statement/i })) as HTMLButtonElement;
    await waitFor(() => expect(btn.disabled).toBe(false));
    fireEvent.click(btn);
    await screen.findByRole("button", { name: "Keep all" });
    fireEvent.click(screen.getByRole("button", { name: "Keep all" }));
    expect(document.body.textContent).toMatch(/In 100\.00 · Out 4\.50/);
    const desc = screen.getByLabelText("Description for 2026-10-01") as HTMLInputElement;
    fireEvent.change(desc, { target: { value: " " } });
    expect(screen.getByText(/missing a description/)).toBeTruthy();
    const confirm = screen.getByRole("button", { name: /to ledger/i }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    const date = screen.getByLabelText("Date for Pay") as HTMLInputElement;
    fireEvent.change(date, { target: { value: "13/45" } });
    expect(date.getAttribute("aria-invalid")).toBe("true");
  });
});
