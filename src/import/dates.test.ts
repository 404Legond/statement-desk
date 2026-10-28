import { describe, expect, it } from "vitest";
import { detectDateOrder, findDateToken, isValidIsoDate, parseDateToken } from "./dates";

describe("dates", () => {
  it("rejects impossible calendar days without timezone rollover", () => {
    expect(isValidIsoDate("2025-02-31")).toBe(false);
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2025-02-29")).toBe(false);
    expect(parseDateToken("02/31/2025")).toBeNull();
  });

  it("reads month names and ISO dates as calendar days", () => {
    expect(parseDateToken("2025-01-15")).toBe("2025-01-15");
    expect(parseDateToken("15-Jan-2025")).toBe("2025-01-15");
    expect(parseDateToken("January 15, 2025")).toBe("2025-01-15");
  });

  it("detects day-first files and keeps month-first as the US default", () => {
    expect(detectDateOrder(["31/01/2025", "15/01/2025"]).order).toBe("dmy");
    expect(parseDateToken("05/03/2025", "dmy")).toBe("2025-03-05");
    expect(parseDateToken("05/03/2025", "mdy")).toBe("2025-05-03");
    expect(detectDateOrder(["01/15/2025"]).order).toBe("mdy");
    expect(parseDateToken("99/01/01")).toBeNull();
  });

  it("does not treat a Bank of America phone line or a money amount as a date", () => {
    const line = "1.888.BUSINESS (1.888.287.4637) fee 16.00 on 01/15/25";
    expect(findDateToken(line)?.raw).toBe("01/15/25");
    expect(detectDateOrder(["01/15/25", "02/03/25", "16.00", "8.68"]).conflict).toBe(false);
  });
});
