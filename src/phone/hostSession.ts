import Peer, { type DataConnection } from "peerjs";
import { FileAssembler, isControlMsg, type FileMeta } from "./transfer";

export type HostStatus =
  | { phase: "starting" }
  | { phase: "waiting"; peerId: string }
  | { phase: "connected" }
  | { phase: "receiving"; progress: number; name: string }
  | { phase: "done"; file: File }
  | { phase: "error"; message: string };

type Listener = (s: HostStatus) => void;

/** Desktop side: wait for a phone to connect and push one statement file. */
export class HostSession {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private assembler = new FileAssembler();
  private meta: FileMeta | null = null;
  private closed = false;
  private listeners = new Set<Listener>();

  onStatus(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(s: HostStatus) {
    if (this.closed && s.phase !== "error") return;
    for (const fn of this.listeners) fn(s);
  }

  start() {
    this.emit({ phase: "starting" });
    const peer = new Peer({ debug: 0 });
    this.peer = peer;

    peer.on("open", (id) => {
      if (this.closed) return;
      this.emit({ phase: "waiting", peerId: id });
    });

    peer.on("connection", (conn) => {
      if (this.closed) {
        conn.close();
        return;
      }
      // One phone at a time.
      if (this.conn && this.conn.open) {
        conn.close();
        return;
      }
      this.conn = conn;
      this.wire(conn);
    });

    peer.on("error", (err) => {
      if (this.closed) return;
      this.emit({ phase: "error", message: err.message || "Could not start pairing." });
    });

    peer.on("disconnected", () => {
      if (this.closed) return;
      try {
        peer.reconnect();
      } catch {
        this.emit({ phase: "error", message: "Pairing link dropped. Close and try again." });
      }
    });
  }

  private wire(conn: DataConnection) {
    conn.on("open", () => {
      if (this.closed) return;
      this.assembler = new FileAssembler();
      this.meta = null;
      this.emit({ phase: "connected" });
    });

    conn.on("data", (raw) => {
      if (this.closed) return;
      try {
        if (raw instanceof ArrayBuffer) {
          this.assembler.onChunk(raw);
          this.emit({
            phase: "receiving",
            progress: this.assembler.progress(),
            name: this.meta?.name || "statement",
          });
          return;
        }
        if (ArrayBuffer.isView(raw)) {
          const view = raw as ArrayBufferView;
          const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
          const copy = bytes.slice().buffer;
          this.assembler.onChunk(copy);
          this.emit({
            phase: "receiving",
            progress: this.assembler.progress(),
            name: this.meta?.name || "statement",
          });
          return;
        }
        if (typeof Blob !== "undefined" && raw instanceof Blob) {
          void raw.arrayBuffer().then((buf) => {
            if (this.closed) return;
            this.assembler.onChunk(buf);
            this.emit({
              phase: "receiving",
              progress: this.assembler.progress(),
              name: this.meta?.name || "statement",
            });
          });
          return;
        }
        if (isControlMsg(raw)) {
          if (raw.kind === "meta") {
            this.meta = raw;
            this.assembler.onMeta(raw);
            this.emit({ phase: "receiving", progress: 0, name: raw.name });
            return;
          }
          if (raw.kind === "done") {
            const file = this.assembler.finish();
            this.emit({ phase: "done", file });
            return;
          }
          if (raw.kind === "error") {
            this.emit({ phase: "error", message: raw.message });
          }
        }
      } catch (e) {
        this.emit({ phase: "error", message: (e as Error).message || "Transfer failed." });
      }
    });

    conn.on("close", () => {
      if (this.closed) return;
      // If we already finished, ignore.
    });

    conn.on("error", (err) => {
      if (this.closed) return;
      this.emit({ phase: "error", message: err.message || "Phone disconnected." });
    });
  }

  close() {
    this.closed = true;
    try {
      this.conn?.close();
    } catch {
      /* ignore */
    }
    try {
      this.peer?.destroy();
    } catch {
      /* ignore */
    }
    this.conn = null;
    this.peer = null;
  }
}
