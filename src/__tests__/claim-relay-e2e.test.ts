import { describe, expect, it } from "vitest";
import { decryptBackup, encryptBackup } from "../storage/backup";
import { BACKUP_FORMAT, type BackupData } from "../storage/db";

const RELAY = process.env.PHONE_RELAY_URL || "http://127.0.0.1:8787";

describe("workspace claim package", () => {
  it("round-trips encrypted backup bytes for relay when relay is up", async () => {
    let healthy = false;
    try {
      const h = await fetch(`${RELAY}/health`);
      healthy = h.ok;
    } catch {
      healthy = false;
    }
    if (!healthy) {
      console.warn(`skip claim-relay-e2e: relay not reachable at ${RELAY}`);
      return;
    }

    const data: BackupData = {
      format: BACKUP_FORMAT,
      v: 1,
      exportedAt: "2026-01-01T00:00:00.000Z",
      transactions: [],
      categories: [],
      rules: [],
    };
    const text = await encryptBackup(data, "test-pass-123");
    const room = (await fetch(`${RELAY}/api/rooms`, { method: "POST" }).then((r) => r.json())) as {
      id: string;
    };
    const put = await fetch(`${RELAY}/api/rooms/${room.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-Filename": "ws.json" },
      body: text,
    });
    expect(put.ok).toBe(true);
    const fileRes = await fetch(`${RELAY}/api/rooms/${room.id}/file`);
    expect(fileRes.ok).toBe(true);
    const raw = await fileRes.text();
    const again = await decryptBackup<BackupData>(raw, "test-pass-123");
    expect(again.format).toBe(BACKUP_FORMAT);
    expect(again.transactions).toEqual([]);
  });
});
