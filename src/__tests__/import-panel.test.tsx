// @vitest-environment jsdom
import { describe, expect, it, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { ImportPanel } from "../import/ImportPanel";

vi.mock("../storage/db", () => ({
  putStatement: vi.fn(async () => undefined),
  updateStatementRetained: vi.fn(async () => undefined),
  upsertTransactions: vi.fn(async () => "ok"),
  listTransactions: vi.fn(async () => []),
}));

vi.mock("../import/extractPdfText", () => ({
  extractPdfText: vi.fn(async () => ({ pageCount: 1, fullText: "" })),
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
    expect(screen.getByText("No rows to review yet")).toBeTruthy();
    expect(screen.getByText(/Choose a statement file/)).toBeTruthy();
    expect(screen.getByText(/Leaves device/i)).toBeTruthy();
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
