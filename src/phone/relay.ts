import { MAX_PHONE_BYTES } from "./transfer";

/** Public relay base, e.g. https://xxx.trycloudflare.com — empty means PeerJS fallback. */
export function relayBase(): string {
  const fromEnv = (import.meta.env.VITE_PHONE_RELAY as string | undefined)?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  try {
    const q = new URLSearchParams(window.location.search).get("relay");
    if (q) return q.replace(/\/$/, "");
  } catch {
    /* ignore */
  }
  return "";
}

export function relayEnabled(): boolean {
  return relayBase().length > 0;
}

/** Map raw network failures to an actionable message (dead tunnel → "Failed to fetch"). */
export function explainRelayFailure(err: unknown, action = "reach the phone relay"): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed") ||
    lower.includes("network request failed")
  ) {
    const base = relayBase();
    return base
      ? `Could not ${action} (${base}). The temporary tunnel is probably offline — restart npm run phone-relay + the public tunnel, rebuild with VITE_PHONE_RELAY, or open the app with ?relay=https://…`
      : `Could not ${action}. Cross-device send needs a phone relay URL.`;
  }
  return raw || `Could not ${action}.`;
}

async function relayFetch(path: string, init?: RequestInit): Promise<Response> {
  const base = relayBase();
  if (!base) throw new Error("Phone relay is not configured.");
  try {
    return await fetch(`${base}${path}`, init);
  } catch (err) {
    throw new Error(explainRelayFailure(err));
  }
}

/** Quick probe so Create link fails with a clear message before encrypting. */
export async function checkRelayHealth(): Promise<void> {
  const res = await relayFetch("/health");
  if (!res.ok) throw new Error("Phone relay is up but unhealthy. Try again in a moment.");
}

export async function createRelayRoom(): Promise<{ id: string; expiresAt: number }> {
  await checkRelayHealth();
  const res = await relayFetch("/api/rooms", { method: "POST" });
  if (!res.ok) throw new Error("Could not start phone link.");
  return res.json() as Promise<{ id: string; expiresAt: number }>;
}

export type RelayStatus =
  | { status: "waiting"; expiresAt: number }
  | { status: "ready"; name: string; mime: string; size: number; expiresAt: number };

export async function pollRelayRoom(id: string): Promise<RelayStatus> {
  const res = await relayFetch(`/api/rooms/${id}`);
  if (res.status === 404 || res.status === 410) throw new Error("Link expired. Open From another device again.");
  if (!res.ok) throw new Error("Could not check phone link.");
  return res.json() as Promise<RelayStatus>;
}

export async function downloadRelayFile(id: string): Promise<File> {
  const res = await relayFetch(`/api/rooms/${id}/file`);
  if (!res.ok) throw new Error("Could not download the statement from your phone.");
  const buf = await res.arrayBuffer();
  const rawName = res.headers.get("X-Filename");
  const name = rawName ? decodeURIComponent(rawName) : "statement";
  const mime = res.headers.get("Content-Type") || "application/octet-stream";
  return new File([buf], name, { type: mime, lastModified: Date.now() });
}

export async function uploadRelayFile(id: string, file: File, relay = relayBase()): Promise<void> {
  if (file.size > MAX_PHONE_BYTES) throw new Error("File is over 50 MB.");
  const base = (relay || relayBase()).replace(/\/$/, "");
  if (!base) throw new Error("Phone relay is not configured.");
  let res: Response;
  try {
    res = await fetch(`${base}/api/rooms/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-Filename": file.name,
        "X-Content-Type": file.type || "application/octet-stream",
      },
      body: file,
    });
  } catch (err) {
    throw new Error(explainRelayFailure(err, "upload to the phone relay"));
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error || "Upload failed.");
  }
}

export function phoneUploadUrl(roomId: string, relay = relayBase()): string {
  const u = new URL(window.location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("send", roomId);
  if (relay) u.searchParams.set("relay", relay);
  return u.toString();
}

/** Link the other laptop opens to claim an encrypted workspace package. */
export function claimWorkspaceUrl(roomId: string, relay = relayBase()): string {
  const u = new URL(window.location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("claim", roomId);
  if (relay) u.searchParams.set("relay", relay);
  return u.toString();
}
