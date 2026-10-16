import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Workspace } from "../Workspace";
import { createRow } from "../engine";

describe("Workspace grid", () => {
  it("edits a cell with Enter, typing and Enter, and adds rows", () => {
    const rows = [createRow("income", { id: "a", description: "Pay", amount: 10, date: "2026-01-01" })];
    const onChange = vi.fn();
    render(<Workspace transactions={rows} onChange={onChange} />);
    const cell = screen.getByLabelText("Amount: $10.00");
    fireEvent.click(cell);
    fireEvent.keyDown(cell, { key: "Enter" });
    const input = screen.getByLabelText("Edit Amount");
    fireEvent.change(input, { target: { value: "25.5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0][0].amount).toBe(25.5);
    fireEvent.click(screen.getAllByText("+ Add row")[1]);
    expect(onChange.mock.calls[1][0].at(-1).type).toBe("expenditure");
  });
});
