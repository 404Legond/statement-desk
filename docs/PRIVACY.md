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

## Storage

- Primary store: IndexedDB via `idb` on the user’s browser profile
- No server-side persistence
- Erase-all must clear IndexedDB keys used by this app and any retained statement blobs the user opted to keep

## Review checklist for contributors

1. Do not add analytics packages or tracking pixels.
2. Do not call external OCR/cloud document APIs.
3. If a dependency makes network calls by default, disable or replace it.
4. Document any new same-origin asset (e.g. WASM) in this file.
