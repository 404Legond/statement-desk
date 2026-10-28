/** Peer-to-peer statement transfer protocol (WebRTC data connection). */

export const MAX_PHONE_BYTES = 50 * 1024 * 1024;
export const CHUNK_SIZE = 16 * 1024;

export type FileMeta = {
  v: 1;
  kind: "meta";
  name: string;
  mime: string;
  size: number;
};

export type FileDone = { v: 1; kind: "done" };
export type FileError = { v: 1; kind: "error"; message: string };
export type ControlMsg = FileMeta | FileDone | FileError;

export function isControlMsg(data: unknown): data is ControlMsg {
  return !!data && typeof data === "object" && (data as ControlMsg).v === 1 && "kind" in (data as object);
}

export function readSendHostId(): string | null {
  try {
    const id = new URLSearchParams(window.location.search).get("send");
    // Relay rooms are 32-hex; PeerJS ids are broader.
    return id && /^[a-zA-Z0-9_-]{3,64}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Workspace claim links use ?claim=<32-hex room id>. */
export function readClaimRoomId(): string | null {
  try {
    const id = new URLSearchParams(window.location.search).get("claim");
    return id && /^[a-f0-9]{32}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function isRelayRoomId(id: string): boolean {
  return /^[a-f0-9]{32}$/.test(id);
}

/** Reassemble binary chunks after a meta message. */
export class FileAssembler {
  private meta: FileMeta | null = null;
  private chunks: ArrayBuffer[] = [];
  private received = 0;

  onMeta(meta: FileMeta) {
    this.meta = meta;
    this.chunks = [];
    this.received = 0;
  }

  onChunk(buf: ArrayBuffer) {
    if (!this.meta) throw new Error("Chunk arrived before file info.");
    this.chunks.push(buf);
    this.received += buf.byteLength;
    if (this.received > this.meta.size) {
      throw new Error("Transfer larger than declared size.");
    }
  }

  progress(): number {
    if (!this.meta || this.meta.size <= 0) return 0;
    return Math.min(1, this.received / this.meta.size);
  }

  finish(): File {
    if (!this.meta) throw new Error("No file info.");
    if (this.received !== this.meta.size) {
      throw new Error(`Incomplete transfer (${this.received} / ${this.meta.size} bytes).`);
    }
    const blob = new Blob(this.chunks, { type: this.meta.mime || "application/octet-stream" });
    return new File([blob], this.meta.name || "statement", {
      type: this.meta.mime || "application/octet-stream",
      lastModified: Date.now(),
    });
  }
}

export async function sendFileOver(
  send: (data: unknown) => void,
  file: File,
  onProgress?: (ratio: number) => void,
): Promise<void> {
  if (file.size > MAX_PHONE_BYTES) {
    send({ v: 1, kind: "error", message: "File is over 50 MB." } satisfies FileError);
    throw new Error("File is over 50 MB.");
  }
  const meta: FileMeta = {
    v: 1,
    kind: "meta",
    name: file.name,
    mime: file.type || "application/octet-stream",
    size: file.size,
  };
  send(meta);
  let offset = 0;
  while (offset < file.size) {
    const slice = file.slice(offset, offset + CHUNK_SIZE);
    const buf = await slice.arrayBuffer();
    send(buf);
    offset += buf.byteLength;
    onProgress?.(file.size ? offset / file.size : 1);
  }
  send({ v: 1, kind: "done" } satisfies FileDone);
}
