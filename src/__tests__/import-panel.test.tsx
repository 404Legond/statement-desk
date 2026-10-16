// @vitest-environment jsdom
import { describe, expect, it, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { ImportPanel } from "../import/ImportPanel";

vi.mock("../storage/db", () => ({
  putStatement: vi.fn(async () => undefined),
  updateStatementRetained: vi.fn(async () => undefined),
}));

afterEach(cleanup);

describe("ImportPanel — real file, honest OCR gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("starts with honest empty extract table and disabled Process", () => {
    render(<ImportPanel />);
    expect(screen.getByText("No rows extracted yet")).toBeTruthy();
    expect(screen.getByText(/Choose a statement file/)).toBeTruthy();
    const btn = screen.getByRole("button", { name: /Process statement/i }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(document.body.textContent).not.toMatch(/\$\d/);
  });

  it("stores a PDF selection and Process shows OCR-not-ready without inventing rows", async () => {
    const { putStatement } = await import("../storage/db");
    render(<ImportPanel />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["%PDF-fake"], "chase-oct.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(putStatement).toHaveBeenCalled());
    expect(screen.getByText("chase-oct.pdf")).toBeTruthy();
    const btn = screen.getByRole("button", { name: /Process statement/i }) as HTMLButtonElement;
    await waitFor(() => expect(btn.disabled).toBe(false));
    fireEvent.click(btn);
    await waitFor(() =>
      expect(screen.getAllByText(/Text extraction isn’t hooked up yet/).length).toBeGreaterThanOrEqual(1),
    );
    expect(screen.getByText("No rows extracted yet")).toBeTruthy();
    expect(screen.getByText("chase-oct.pdf")).toBeTruthy();
  });
});
