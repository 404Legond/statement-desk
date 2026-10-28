# Statement Desk

Private, local-only web app that turns bank statements into an editable **Income | Expenditures** spreadsheet.

No login. No cloud sync. No analytics. All data stays in your browser (IndexedDB). The hosted site only serves the app files — your statements never leave the device.

## Live site

**https://98b553f6c1ac49d8.flypod.page**

Open that link in any browser. Anonymous host deploys expire after ~14 days unless claimed; for a permanent GitHub Pages URL, merge to `main`, then set **Settings → Pages → Source: GitHub Actions** (repo must be public, or on a plan that includes Pages for private repos).

### Cross-device send (relay)

Phone or second laptop → Import (**From another device**), or move the whole workspace (**Settings → Backup → Send to another device**).

```bash
npm run phone-relay          # http://localhost:8787
# public tunnel (must stay running — quick tunnels die and break Create link):
npx cloudflared tunnel --url http://127.0.0.1:8787
# rebuild the web app with that HTTPS URL, then:
VITE_PHONE_RELAY=https://your-tunnel.trycloudflare.com npm run build
npx flypod update ./dist
```

If Create link shows a fetch/relay error, the tunnel is offline. Restart relay + tunnel, rebuild, and `flypod update` again (same site URL so IndexedDB is preserved).

Dev shortcut without rebuilding: open the app with `?relay=https://your-relay.example`.

Redeploy a fresh preview from this repo:

```bash
npm run build
npx flypod update ./dist   # or: npx flypod ./dist
```

## Quick start (local)

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

```bash
npm test          # Vitest
npm run build     # production build (bumps ordered build # in build-number.json)
npm run preview   # serve the build
```

### Soft updates

Each production build writes `version.json` with an ordered build number (`#12`, `#13`, …). Open tabs poll that file and show **Would you like to update?** — nothing refreshes until you press **Update**. Your ledger stays in IndexedDB; the current screen (nav + search) is restored after the update.

## How to use

Start-to-finish: [docs/HOWTO.md](docs/HOWTO.md).

## Privacy

See [docs/PRIVACY.md](docs/PRIVACY.md). Statement data must never be sent to external hosts. OCR assets, when added, will be bundled in-repo and loaded same-origin only.

## Product

Full brief: [docs/PRODUCT.md](docs/PRODUCT.md). Handoff / roles: [docs/HANDOFF.md](docs/HANDOFF.md).

## Planned CLI

Local commands (not shipped yet):

```bash
statement-desk export --format csv --out ./ledger.csv
statement-desk export --format json --out ./backup.json
statement-desk import-backup ./backup.json
```

Exports will write files on disk only—no network.

## Stack

- Vite + React + TypeScript
- CSS modules + design tokens (`src/styles/tokens.css`)
- IndexedDB via [`idb`](https://github.com/jakearchibald/idb)

## License

Private repository. All rights reserved unless otherwise noted.
