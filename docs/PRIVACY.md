# Privacy & network policy

Statement Desk is designed so bank data never leaves the user’s machine.

## Forbidden

- Analytics, telemetry, or crash-reporting SDKs
- `fetch` / XHR / WebSocket calls to external hosts for statement content, OCR APIs, or sync
- Third-party CDNs for runtime app code (fonts may be self-hosted only)
- Login, accounts, or remote auth

## Allowed

- Same-origin static assets served by the local Vite / production build
- **pdf.js worker** (`pdfjs-dist/build/pdf.worker.min.mjs`): bundled by Vite into the production build and loaded from the app origin via `import.meta.url`. Used only for local PDF text extraction in Import. Do not set `cMapUrl`, `standardFontDataUrl`, or any remote `workerSrc` — no CDN / third-party fetches.
- **Optional future:** WASM / model weights for on-device OCR, **bundled in this repository** and loaded from the same origin—not downloaded from a third-party API at runtime
- User-initiated file download (export) via the browser download mechanism (local blob URLs)
- **Send by phone (user-initiated):** WebRTC peer link between this browser and the user’s phone. A short-lived pairing broker (PeerJS) helps the two browsers find each other; **statement file bytes go over the peer data channel**, not through Statement Desk servers. Closing the Send by phone dialog ends the link. Do not add cloud OCR, sync of the ledger, or analytics on this path.

## Storage

- Primary store: IndexedDB via `idb` on the user’s browser profile
- No server-side persistence
- Erase-all must clear IndexedDB keys used by this app and any retained statement blobs the user opted to keep

## Review checklist for contributors

1. Do not add analytics packages or tracking pixels.
2. Do not call external OCR/cloud document APIs.
3. If a dependency makes network calls by default, disable or replace it.
4. Document any new same-origin asset (e.g. WASM) in this file.

## Saving, backup and restore
- **Save states** in the top bar: *Saving…* (writes in flight, with count), *Saved h:mm*, *Save failed* + **Retry**. All writes go to IndexedDB in this browser only.
- **Backup** (Settings → Backup & restore) downloads a local JSON file. Encrypted backups use AES-GCM 256 with a PBKDF2-SHA256 (310k) key from your passphrase, all in WebCrypto.
- **Passphrase: no recovery.** It is never stored or transmitted. Lose it and the encrypted backup cannot be opened by anyone, including us.
- **Restore** validates the file, shows counts and backup date, and only replaces data after explicit *Replace and restore*. A wrong passphrase or bad file changes nothing.
