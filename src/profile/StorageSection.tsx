import { useEffect, useRef, useState } from "react";
import { decryptBackup, encryptBackup } from "../storage/backup";
import { eraseAllData, exportBackupData, importBackupData, listAudit, type BackupData } from "../storage/db";
import type { AuditEntry } from "../types";
import styles from "./ProfileSheet.module.css";
import { loadProfile, saveProfile } from "./profile";

const LAST_BACKUP_KEY = "sd-last-backup-at";
type Status = { tone: "ok" | "error" | "busy"; text: string } | null;

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Never");

/** Backup & restore — everything runs locally; files only go where the user saves them. */
export function StorageSection() {
  const [lastBackup, setLastBackup] = useState<string | null>(() => localStorage.getItem(LAST_BACKUP_KEY));
  const [encrypt, setEncrypt] = useState(true);
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [status, setStatus] = useState<Status>(null);
  const [restore, setRestore] = useState<{ name: string; text: string; encrypted: boolean } | null>(null);
  const [restorePass, setRestorePass] = useState("");
  const [preview, setPreview] = useState<BackupData | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [eraseArmed, setEraseArmed] = useState(false);
  const [syncUrl, setSyncUrl] = useState("");
  const [syncCode, setSyncCode] = useState("");
  const [syncState, setSyncState] = useState<"off" | "hosting" | "connected">("off");
  const syncSocket = useRef<WebSocket | null>(null);

  useEffect(() => {
    void listAudit().then((rows) => setAudit(rows.slice(0, 12))).catch(() => {});
  }, []);

  const mismatch = encrypt && pass2.length > 0 && pass !== pass2;
  const canBackup = !encrypt || (pass.length >= 8 && pass === pass2);

  async function doBackup() {
    setStatus({ tone: "busy", text: "Preparing backup…" });
    try {
      const data = await exportBackupData();
      const shareData = { ...data, profile: loadProfile() };
      const text = encrypt ? await encryptBackup(shareData, pass) : JSON.stringify(shareData, null, 2);
      download(text, `statement-desk-${encrypt ? "encrypted-" : ""}backup-${stamp()}.json`);
      const now = new Date().toISOString();
      localStorage.setItem(LAST_BACKUP_KEY, now);
      setLastBackup(now);
      setPass(""); setPass2("");
      setStatus({ tone: "ok", text: `Backup downloaded — ${data.transactions.length} transactions, ${data.categories.length} categories, ${data.rules.length} rules.` });
    } catch (e) {
      setStatus({ tone: "error", text: `Backup failed: ${(e as Error).message}. Nothing was changed.` });
    }
  }

  async function pickFile(f: File | undefined) {
    setPreview(null); setRestorePass(""); setStatus(null);
    if (!f) return;
    const text = await f.text();
    try {
      const o = JSON.parse(text);
      if (o?.format === "statement-desk-backup") return setRestore({ name: f.name, text, encrypted: true });
      if (o?.format === "statement-desk-data") { setRestore({ name: f.name, text, encrypted: false }); return setPreview(o); }
      throw new Error();
    } catch {
      setRestore(null);
      setStatus({ tone: "error", text: `${f.name} isn't a Statement Desk backup. Nothing was changed.` });
    }
  }

  async function unlock() {
    if (!restore) return;
    setStatus({ tone: "busy", text: "Decrypting…" });
    try {
      setPreview(await decryptBackup<BackupData>(restore.text, restorePass));
      setStatus(null);
    } catch (e) {
      setStatus({ tone: "error", text: `${(e as Error).message}. Check the passphrase — it can't be recovered or reset.` });
    }
  }

  async function confirmRestore() {
    if (!preview) return;
    setStatus({ tone: "busy", text: "Restoring…" });
    try {
      await importBackupData(preview);
      if (preview.profile) saveProfile(preview.profile);
      setStatus({ tone: "ok", text: "Restored. Reloading…" });
      setTimeout(() => window.location.reload(), 600);
    } catch (e) {
      setStatus({ tone: "error", text: `Restore failed: ${(e as Error).message}. Your current data was not changed.` });
    }
  }

  async function connectSync(url: string, hosting = false) {
    const clean = url.trim();
    if (!/^ws:\/\/[^/]+\/.+/.test(clean)) { setStatus({ tone: "error", text: "Enter the pairing code exactly as shown on the other computer." }); return; }
    syncSocket.current?.close();
    const socket = new WebSocket(clean);
    syncSocket.current = socket;
    socket.onopen = () => {
      setSyncState("connected");
      setStatus({ tone: "ok", text: hosting ? "Waiting for the other computer to connect…" : "Connected. Syncing encrypted data on this Wi‑Fi network." });
      void exportBackupData().then((data) => encryptBackup({ ...data, profile: loadProfile() }, clean.split("/").pop()!).then((payload) => socket.send(JSON.stringify({ type: "snapshot", payload }))));
    };
    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type !== "snapshot") return;
        void decryptBackup<BackupData>(msg.payload, clean.split("/").pop()!).then(async (data) => { await importBackupData(data); if (data.profile) saveProfile(data.profile); window.location.reload(); });
      } catch { setStatus({ tone: "error", text: "A sync message could not be read. The local data was not changed." }); }
    };
    socket.onerror = () => setStatus({ tone: "error", text: "Could not connect. Make sure both computers are on the same Wi‑Fi and the pairing code is current." });
  }

  async function hostSync() {
    if (!window.statementDeskSync) { setStatus({ tone: "error", text: "LAN sync is available in the desktop app, not the browser preview." }); return; }
    const result = await window.statementDeskSync.start();
    setSyncUrl(result.url); setSyncCode(result.url); setSyncState("hosting");
    await connectSync(result.url, true);
  }

  function cancelRestore() {
    setRestore(null); setPreview(null); setRestorePass(""); setStatus(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <section className={styles.section} aria-labelledby="sd-settings-storage">
      <div className={styles.sectionHead}>
          <h3 id="sd-settings-storage" className={styles.sectionTitle}>Move data to another computer</h3>
        <p className={styles.helper}>
          Export one file here, send it to the other computer, then choose Import shared data. Your ledger, categories, rules, tax labels, edit history, and profile move together.
        </p>
      </div>

      <dl className={styles.kv}>
        <dt>Storage</dt><dd>IndexedDB, this browser only</dd>
        <dt>Last backup</dt><dd className={lastBackup ? "" : styles.kvWarn}>{fmt(lastBackup)}</dd>
      </dl>

      <div className={styles.subBlock} id="sd-backup">
        <label className={styles.check}>
          <input type="checkbox" checked={encrypt} onChange={(e) => setEncrypt(e.target.checked)} />
          <span>Encrypt with a passphrase (recommended)</span>
        </label>
        {encrypt && (
          <>
            <div className={styles.row2}>
              <label className={styles.field}>
                <span className={styles.label}>Passphrase</span>
                <input type="password" value={pass} autoComplete="new-password" minLength={8}
                  onChange={(e) => setPass(e.target.value)} placeholder="At least 8 characters" />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Confirm passphrase</span>
                <input type="password" value={pass2} autoComplete="new-password" aria-invalid={mismatch || undefined}
                  onChange={(e) => setPass2(e.target.value)} />
              </label>
            </div>
            <p className={styles.callout} role="note">
              <strong>There is no recovery.</strong> The passphrase is never stored or sent anywhere. If you lose it, the encrypted backup can't be opened — by you or anyone else.
            </p>
          </>
        )}
        {!encrypt && <p className={styles.fieldHint}>Plain JSON is readable by anyone who has the file.</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={!canBackup} onClick={doBackup}>
            Export share file
          </button>
          {mismatch && <span className={styles.errText}>Passphrases don't match</span>}
        </div>
      </div>

      <div className={styles.subBlock} id="sd-restore">
        <span className={styles.label}>Import shared data</span>
        <p className={styles.fieldHint}>On the other computer, choose the file you exported above. Import replaces its current ledger after you review the summary.</p>
        {!restore && (
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={() => fileRef.current?.click()}>Choose share file…</button>
          </div>
        )}
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => void pickFile(e.target.files?.[0])} />
        {restore && !preview && restore.encrypted && (
          <div className={styles.actions}>
            <label className={`${styles.field} ${styles.grow}`}>
              <span className={styles.label}>Passphrase for {restore.name}</span>
              <input type="password" value={restorePass} autoComplete="current-password"
                onChange={(e) => setRestorePass(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void unlock(); } }} />
            </label>
            <button type="button" className={styles.primary} disabled={!restorePass} onClick={unlock}>Unlock</button>
            <button type="button" className={styles.secondary} onClick={cancelRestore}>Cancel</button>
          </div>
        )}
        {preview && (
          <div className={styles.confirmBox}>
            <p className={styles.helper}>
              <strong>{restore?.name}</strong> — backed up {fmt(preview.exportedAt)}: {preview.transactions.length} transactions, {preview.categories.length} categories, {preview.rules.length} rules. This replaces what's here now.
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.danger} onClick={confirmRestore}>Replace and restore</button>
              <button type="button" className={styles.secondary} onClick={cancelRestore}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      <div className={styles.subBlock} id="sd-sync">
        <span className={styles.label}>Connect another computer</span>
        <p className={styles.fieldHint}>No account or cloud service. Both computers must be on the same Wi‑Fi. The pairing code contains a temporary local address and secret.</p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => void hostSync()} disabled={syncState !== "off"}>Create pairing code</button>
          {syncState !== "off" && <button type="button" className={styles.secondary} onClick={() => { syncSocket.current?.close(); void window.statementDeskSync?.stop(); setSyncState("off"); setSyncUrl(""); }}>Disconnect</button>}
        </div>
        {syncCode && <label className={styles.field}><span className={styles.label}>Pairing code</span><input readOnly value={syncCode} onFocus={(e) => e.currentTarget.select()} /></label>}
        <div className={styles.actions}>
          <label className={`${styles.field} ${styles.grow}`}><span className={styles.label}>Join with a code</span><input value={syncUrl} onChange={(e) => setSyncUrl(e.target.value)} placeholder="ws://192.168.x.x:port/secret" /></label>
          <button type="button" className={styles.secondary} onClick={() => void connectSync(syncUrl)}>Connect</button>
        </div>
        {syncState === "connected" && <p className={styles.fieldHint} role="status">Connected on this Wi‑Fi network. Data is encrypted before transfer.</p>}
      </div>

      <div className={styles.subBlock}>
        <span className={styles.label}>Recent edits</span>
        {audit.length === 0 ? (
          <p className={styles.fieldHint}>Edits, imports, and restores update your ledger automatically.</p>
        ) : (
          <ul className={styles.privacyList}>
            {audit.map((entry) => (
              <li key={entry.id}>{new Date(entry.at).toLocaleString()} — {entry.summary}</li>
            ))}
          </ul>
        )}
      </div>

      <div className={styles.subBlock} id="sd-erase">
        <span className={styles.label}>Erase everything</span>
        <p className={styles.fieldHint}>Removes transactions, categories, rules, statement files, and the audit log from this browser. Download a backup first if you might need them.</p>
        {eraseArmed ? (
          <div className={styles.actions}>
            <button type="button" className={styles.danger} onClick={() => {
              void eraseAllData().then(() => window.location.reload());
            }}>Erase all data</button>
            <button type="button" className={styles.secondary} onClick={() => setEraseArmed(false)}>Cancel</button>
          </div>
        ) : (
          <div className={styles.actions}>
            <button type="button" className={styles.danger} onClick={() => setEraseArmed(true)}>Erase all data…</button>
          </div>
        )}
      </div>

      {status && (
        <p className={status.tone === "error" ? styles.errText : styles.fieldHint} role={status.tone === "error" ? "alert" : "status"}>
          {status.text}
        </p>
      )}
    </section>
  );
}
