import { describe, expect, it } from "vitest";
import { FileAssembler, phoneUploadUrl, readSendHostId } from "../phone/transfer";

describe("phone transfer", () => {
  it("reassembles chunked files", () => {
    const a = new FileAssembler();
    a.onMeta({ v: 1, kind: "meta", name: "stmt.pdf", mime: "application/pdf", size: 5 });
    a.onChunk(new Uint8Array([1, 2]).buffer);
    a.onChunk(new Uint8Array([3, 4, 5]).buffer);
    expect(a.progress()).toBe(1);
    const file = a.finish();
    expect(file.name).toBe("stmt.pdf");
    expect(file.size).toBe(5);
    expect(file.type).toBe("application/pdf");
  });

  it("rejects incomplete transfers", () => {
    const a = new FileAssembler();
    a.onMeta({ v: 1, kind: "meta", name: "x.pdf", mime: "application/pdf", size: 4 });
    a.onChunk(new Uint8Array([1, 2]).buffer);
    expect(() => a.finish()).toThrow(/Incomplete/);
  });

  it("builds and reads send host urls", () => {
    const url = phoneUploadUrl("abc_12-Z");
    expect(url).toContain("send=abc_12-Z");
    const prev = window.location.href;
    window.history.replaceState({}, "", url);
    expect(readSendHostId()).toBe("abc_12-Z");
    window.history.replaceState({}, "", prev);
    expect(readSendHostId()).toBeNull();
  });
});
