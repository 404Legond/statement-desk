/**
 * Encrypted local backups. AES-GCM 256 with a key from PBKDF2-SHA256 (310k iterations) over the
 * user's passphrase. Runs entirely in WebCrypto; nothing leaves the machine. The file is JSON:
 * { format, v, salt, iv, data } with base64 fields.
 */
const ITER = 310_000;
const FORMAT = "statement-desk-backup";

function b64(u: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < u.length; i += chunk) {
    binary += String.fromCharCode(...u.subarray(i, i + chunk));
  }
  return btoa(binary);
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: ITER, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptBackup(payload: unknown, passphrase: string): Promise<string> {
  if (!passphrase) throw new Error("Passphrase required");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource },
    key, new TextEncoder().encode(JSON.stringify(payload))));
  return JSON.stringify({ format: FORMAT, v: 1, salt: b64(salt), iv: b64(iv), data: b64(ct) });
}

export async function decryptBackup<T = unknown>(file: string, passphrase: string): Promise<T> {
  const o = JSON.parse(file);
  if (o?.format !== FORMAT || o.v !== 1) throw new Error("Not a Statement Desk backup");
  const key = await deriveKey(passphrase, unb64(o.salt));
  let pt: ArrayBuffer;
  try {
    pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(o.iv) as BufferSource }, key, unb64(o.data) as BufferSource);
  } catch {
    throw new Error("Wrong passphrase or damaged backup");
  }
  return JSON.parse(new TextDecoder().decode(pt)) as T;
}
