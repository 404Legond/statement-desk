import { useEffect, useState } from "react";
import { BrandMark } from "../brand/BrandMark";
import { decryptBackup } from "../storage/backup";
import { importBackupData, type BackupData } from "../storage/db";
import { downloadRelayFile, relayBase } from "./relay";
import styles from "./PhoneUploadPage.module.css";

type Phase = "loading" | "unlock" | "preview" | "restoring" | "done" | "error";

export function ClaimWorkspacePage({ roomId }: { roomId: string }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [err, setErr] = useState<string | null>(null);
  const [raw, setRaw] = useState<string | null>(null);
  const [fileName, setFileName] = useState("workspace.json");
  const [pass, setPass] = useState("");
  const [preview, setPreview] = useState<BackupData | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!relayBase()) {
        setPhase("error");
        setErr("Missing relay. Open the claim link from the device that created it (it includes ?relay=…).");
        return;
      }
      try {
        const file = await downloadRelayFile(roomId);
        if (cancelled) return;
        setFileName(file.name);
        const text = await file.text();
        setRaw(text);
        // Encrypted backups use format statement-desk-backup; plain uses statement-desk-data.
        try {
          const o = JSON.parse(text) as { format?: string };
          if (o?.format === "statement-desk-data") {
            setPreview(o as BackupData);
            setPhase("preview");
            return;
          }
        } catch {
          /* encrypted blob or invalid — unlock path */
        }
        setPhase("unlock");
      } catch (e) {
        if (!cancelled) {
          setPhase("error");
          setErr((e as Error).message || "Could not download the workspace package.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const unlock = async () => {
    if (!raw) return;
    setErr(null);
    try {
      const data = await decryptBackup<BackupData>(raw, pass);
      setPreview(data);
      setPhase("preview");
    } catch (e) {
      setErr((e as Error).message || "Wrong passphrase.");
    }
  };

  const confirm = async () => {
    if (!preview) return;
    setPhase("restoring");
    setErr(null);
    try {
      await importBackupData(preview);
      setPhase("done");
      window.setTimeout(() => {
        const u = new URL(window.location.href);
        u.search = "";
        window.location.href = u.toString();
      }, 900);
    } catch (e) {
      setPhase("error");
      setErr((e as Error).message || "Restore failed. This browser’s data was not changed.");
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <BrandMark size={32} />
        <div>
          <p className={styles.brand}>Statement Desk</p>
          <p className={styles.sub}>Claim workspace</p>
        </div>
      </header>

      <main className={styles.main}>
        <h1 className={styles.title}>Receive workspace</h1>
        <p className={styles.lead}>
          This replaces transactions, categories, and rules in this browser with the package from your other device.
        </p>

        {phase === "loading" ? <p className={styles.status}>Downloading encrypted package…</p> : null}

        {phase === "unlock" ? (
          <>
            <p className={styles.fileMeta}>Package: {fileName}</p>
            <label className={styles.fieldBlock}>
              <span className={styles.fieldLabel}>Passphrase</span>
              <input
                className={styles.textInput}
                type="password"
                autoComplete="current-password"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void unlock();
                  }
                }}
              />
            </label>
            <button type="button" className={styles.primary} disabled={!pass} onClick={() => void unlock()}>
              Unlock
            </button>
          </>
        ) : null}

        {phase === "preview" && preview ? (
          <>
            <div className={styles.previewCard}>
              <strong>Ready to restore</strong>
              <span>
                {preview.transactions.length} transactions · {preview.categories.length} categories ·{" "}
                {preview.rules.length} rules
              </span>
              <span className={styles.fileMeta}>
                Backed up {new Date(preview.exportedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
              </span>
            </div>
            <button type="button" className={styles.danger} onClick={() => void confirm()}>
              Replace and restore
            </button>
          </>
        ) : null}

        {phase === "restoring" ? <p className={styles.status}>Restoring…</p> : null}
        {phase === "done" ? <p className={styles.status}>Restored — opening Statement Desk…</p> : null}

        {err || phase === "error" ? (
          <p className={styles.err} role="alert">
            {err || "Something went wrong."}
          </p>
        ) : null}
      </main>
    </div>
  );
}
