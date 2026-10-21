import Peer, { type DataConnection } from "peerjs";
import { sendFileOver } from "./transfer";

export type JoinStatus =
  | { phase: "starting" }
  | { phase: "connecting" }
  | { phase: "ready" }
  | { phase: "sending"; progress: number }
  | { phase: "sent" }
  | { phase: "error"; message: string };

type Listener = (s: JoinStatus) => void;

/** Phone side: connect to desktop host and upload one statement. */
export class JoinSession {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private closed = false;
  private listeners = new Set<Listener>();
  private hostId: string;

  constructor(hostId: string) {
    this.hostId = hostId;
  }

  onStatus(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(s: JoinStatus) {
    if (this.closed && s.phase !== "error") return;
    for (const fn of this.listeners) fn(s);
  }

  start() {
    this.emit({ phase: "starting" });
    const peer = new Peer({ debug: 0 });
    this.peer = peer;

    peer.on("open", () => {
      if (this.closed) return;
      this.emit({ phase: "connecting" });
      const conn = peer.connect(this.hostId, { reliable: true });
      this.conn = conn;
      conn.on("open", () => {
        if (this.closed) return;
        this.emit({ phase: "ready" });
      });
      conn.on("error", (err) => {
        if (this.closed) return;
        this.emit({ phase: "error", message: err.message || "Could not reach your computer." });
      });
      conn.on("close", () => {
        if (this.closed) return;
        this.emit({ phase: "error", message: "Connection closed. Scan a fresh code from your computer." });
      });
    });

    peer.on("error", (err) => {
      if (this.closed) return;
      this.emit({ phase: "error", message: err.message || "Could not start phone link." });
    });
  }

  async send(file: File) {
    if (!this.conn?.open) {
      this.emit({ phase: "error", message: "Not connected yet. Wait a moment, then try again." });
      return;
    }
    this.emit({ phase: "sending", progress: 0 });
    try {
      await sendFileOver((data) => this.conn?.send(data), file, (ratio) => {
        this.emit({ phase: "sending", progress: ratio });
      });
      this.emit({ phase: "sent" });
    } catch (e) {
      this.emit({ phase: "error", message: (e as Error).message || "Send failed." });
    }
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
