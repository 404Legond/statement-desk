import { describe, expect, it } from "vitest";
import { FileAssembler, isRelayRoomId, readClaimRoomId, readSendHostId } from "../phone/transfer";
import { phoneUploadUrl } from "../phone/relay";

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

  it("reads send host ids and builds phone urls", () => {
    expect(isRelayRoomId("a".repeat(32))).toBe(true);
    expect(isRelayRoomId("not-a-relay-id")).toBe(false);
    const prev = window.location.href;
    window.history.replaceState({}, "", "/?send=abc_12-Z");
    expect(readSendHostId()).toBe("abc_12-Z");
    const url = phoneUploadUrl("deadbeef".repeat(4), "https://relay.example");
    expect(url).toContain("send=");
    expect(url).toContain("relay=https%3A%2F%2Frelay.example");
    window.history.replaceState({}, "", prev);
  });

  it("reads claim room ids for workspace handoff", () => {
    const prev = window.location.href;
    const id = "ab".repeat(16);
    window.history.replaceState({}, "", `/?claim=${id}&relay=https://relay.example`);
    expect(readClaimRoomId()).toBe(id);
    window.history.replaceState({}, "", "/?claim=not-hex");
    expect(readClaimRoomId()).toBeNull();
    window.history.replaceState({}, "", prev);
  });
});
