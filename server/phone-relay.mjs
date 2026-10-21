#!/usr/bin/env node
/**
 * Ephemeral Send-by-phone relay.
 * Rooms expire after TTL; file bytes are held in memory once, then deleted on download.
 *
 *   PORT=8787 node server/phone-relay.mjs
 */
import http from "node:http";
import { randomBytes } from "node:crypto";

const PORT = Number(process.env.PORT || 8787);
const TTL_MS = Number(process.env.PHONE_ROOM_TTL_MS || 15 * 60 * 1000);
const MAX_BYTES = Number(process.env.PHONE_MAX_BYTES || 50 * 1024 * 1024);

/** @typedef {{ id: string, createdAt: number, expiresAt: number, name?: string, mime?: string, size?: number, buf?: Buffer, taken?: boolean }} Room */

/** @type {Map<string, Room>} */
const rooms = new Map();

function purge() {
  const now = Date.now();
  for (const [id, room] of rooms) {
    if (room.expiresAt <= now || room.taken) rooms.delete(id);
  }
}
setInterval(purge, 30_000).unref();

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store",
  });
  res.end(data);
}

function cors(req, res) {
  const origin = req.headers.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Filename, X-Content-Type");
  res.setHeader("Access-Control-Expose-Headers", "X-Filename, Content-Type, Content-Length");
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error("File too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function newId() {
  return randomBytes(16).toString("hex");
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  try {
    if (req.method === "GET" && path === "/health") {
      return json(res, 200, { ok: true, rooms: rooms.size });
    }

    if (req.method === "POST" && path === "/api/rooms") {
      purge();
      const id = newId();
      const now = Date.now();
      rooms.set(id, { id, createdAt: now, expiresAt: now + TTL_MS });
      return json(res, 201, { id, expiresAt: now + TTL_MS });
    }

    const roomMatch = path.match(/^\/api\/rooms\/([a-f0-9]{32})$/);
    const fileMatch = path.match(/^\/api\/rooms\/([a-f0-9]{32})\/file$/);

    if (req.method === "GET" && roomMatch) {
      const room = rooms.get(roomMatch[1]);
      if (!room || room.expiresAt <= Date.now()) return json(res, 404, { error: "Room not found or expired." });
      if (room.taken) return json(res, 410, { error: "Already collected." });
      if (room.buf) {
        return json(res, 200, {
          status: "ready",
          name: room.name,
          mime: room.mime,
          size: room.size,
          expiresAt: room.expiresAt,
        });
      }
      return json(res, 200, { status: "waiting", expiresAt: room.expiresAt });
    }

    if (req.method === "PUT" && roomMatch) {
      const room = rooms.get(roomMatch[1]);
      if (!room || room.expiresAt <= Date.now()) return json(res, 404, { error: "Room not found or expired." });
      if (room.buf || room.taken) return json(res, 409, { error: "Room already has a file." });
      const buf = await readBody(req, MAX_BYTES);
      if (!buf.length) return json(res, 400, { error: "Empty upload." });
      const name = String(req.headers["x-filename"] || "statement.bin").slice(0, 180);
      const mime = String(req.headers["x-content-type"] || req.headers["content-type"] || "application/octet-stream").slice(0, 120);
      room.buf = buf;
      room.name = name;
      room.mime = mime;
      room.size = buf.length;
      return json(res, 200, { ok: true, size: buf.length, name });
    }

    if (req.method === "GET" && fileMatch) {
      const room = rooms.get(fileMatch[1]);
      if (!room || room.expiresAt <= Date.now()) return json(res, 404, { error: "Room not found or expired." });
      if (!room.buf) return json(res, 404, { error: "No file yet." });
      if (room.taken) return json(res, 410, { error: "Already collected." });
      room.taken = true;
      const buf = room.buf;
      const name = room.name || "statement.bin";
      const mime = room.mime || "application/octet-stream";
      rooms.delete(room.id);
      res.writeHead(200, {
        "Content-Type": mime,
        "Content-Length": buf.length,
        "X-Filename": encodeURIComponent(name),
        "Cache-Control": "no-store",
      });
      res.end(buf);
      return;
    }

    json(res, 404, { error: "Not found" });
  } catch (e) {
    const status = e.status || 500;
    json(res, status, { error: e.message || "Server error" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`phone-relay listening on http://0.0.0.0:${PORT}`);
});
