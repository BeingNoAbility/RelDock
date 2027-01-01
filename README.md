English | [简体中文](./README.zh-CN.md)

<p align="center">
  <img src="./apps/web/public/icon.svg" width="84" height="84" alt="RelDock Logo" />
</p>

<h1 align="center">RelDock</h1>

<p align="center">
  <strong>Zero-cost, forkable cross-platform open-source app workbench</strong> — track, verify, and ship curated open-source apps across <strong>Android, macOS, Windows, and Linux</strong> on pure GitHub Pages (<code>USD 0.00 / month</code>).
</p>

---

## 3-Step Zero-Config Fork Guide

No backend server, no database, no paid API, and **zero required repository secrets or variables** — GitHub Actions automatically derives your Pages URL, base subpath (`/<repo>/`, or `/` for `<owner>.github.io`), and `<repo>:` browser storage namespace.

### Step 1 · Fork this repository

Click **Fork** at the top right of GitHub.

### Step 2 · Edit `registry/apps.yaml`

Keep the curated open-source apps or add and remove any OSI-licensed project that ships official installers on GitHub Releases. Each entry only needs **6 minimal fields**:

```yaml
- id: localsend
  repo: localsend/localsend
  name: LocalSend
  categories: [file-transfer]
  i18n:
    en: "Send files over local Wi-Fi."
    zh: "Send files over local Wi-Fi." # Optional Chinese summary for /zh/
```

Optional fields (`alternativesTo`, `homepage`, `iconUrl`, `ecosystems`, `notes`, `license`, `licenseOverride`, `assetOverrides`) can be added whenever needed. You can also maintain an optional [`registry/collections.yaml`](./registry/collections.yaml) to offer one-click starter packs on the **My Apps** page (safe to edit or remove on forks). See [`registry/apps.yaml`](./registry/apps.yaml) and [`registry/categories.yaml`](./registry/categories.yaml) for full examples.

### Step 3 · Enable GitHub Pages

1. Open **Settings → Pages → Build and deployment**.
2. Set **Source** to **GitHub Actions**.
3. Open the **Actions** tab and run **Sync & Deploy RelDock** once (it also runs automatically every day at `02:00 UTC` and on every push to `main`).
4. In ~3 minutes, your workbench is live at `https://<your-username>.github.io/<repo>/` (serving both `/en/` and `/zh/`).

> **Custom domain (optional):** Set repository variables `RELDOCK_SITE` (e.g. `https://apps.example.com`) and `RELDOCK_BASE` (`/`) under **Settings → Secrets and variables → Actions → Variables**.
>
> **Persistent state branch (automatic):** Daily sync automatically creates and maintains an orphan `reldock-state` branch (`repo-locks.json` and `last-good-snapshot.json`) so `main` stays clean and compatible with branch protection, with zero manual setup required on forks.

---

## Key Highlights

- **Zero-Cost Pure GitHub Pages**: Built with Astro 5 true static site generation (SSG) and deployed via `actions/deploy-pages` — zero servers, zero databases, zero paid APIs, `USD 0.00 / month`.
- **Simple / Pro Dual Mode**: Clean, jargon-free cards by default for everyday installs; toggle **Pro** in the header to reveal `SHA-256` checksums, native package manager commands (`brew`, `winget`, `scoop`, `flatpak`), `obtainium://` deep links with HTTPS fallbacks, cross-registry verification records, VirusTotal hash lookup links, and an off-by-default verified custom mirror command generator (anti-ClickFix).
- **Explicit Device Switcher**: Always-visible `OS · Arch` switcher (`Mac (Apple Silicon)`, `Mac (Intel)`, `Windows`, `Windows (ARM)`, `Android`, `Linux`) that bypasses browser User-Agent freezing to highlight the single best-fit official installer.
- **In-Place Home Detail Modal & All-Platform Downloads**: Click any catalog card on the home page to inspect downloads, install tips, save state, and Pro CLI/verification details in an in-place modal without losing scroll position, or open the full detail page for an **All Platforms** download overview across every supported OS and architecture.
- **4-Tier Zero-Personal-Avatar Icon Pipeline**: CI resolves app icons in strict priority order — (1) curated allowlisted `iconUrl`, (2) official open stores (Flathub AppStream → F-Droid), (3) GitHub **Organization** avatars only (personal `User` avatars are strictly refused), and (4) deterministic low-saturation 2-letter monogram fallback — normalizing every icon into a local `96×96` WebP asset (zero runtime third-party image hotlinks, zero SVG XSS).
- **My Apps Inline Instant Search & 10ms Version Radar**: Add apps directly inside **My Apps** with a keyboard-driven inline instant search card (`↑↓` / `Enter` / `Esc`); fetch a single `< 5 KB` gzip `latest-versions.json` to diff saved versions locally in ~10ms with zero GitHub API calls; share stacks via anti-phishing short-ID URL hashes, back up locally as JSON, and export cross-platform setups including **UniGetUI `.ubundle` v2** (hard-locked `SkipHashCheck: false` and `CustomParameters: []`), `Brewfile`, `winget-import.json`, `scoop`, `flatpak`, `Obtainium JSON`, and `OPML`.
- **3-Tier Supply-Chain Transparency & Anomaly Freeze Sentinel**:
  - **Tier A (`Cross-Registry Verified`)**: Upstream GitHub native `SHA-256` digest matches independent Homebrew Cask or Scoop manifests for the exact same version and release asset URL.
  - **Tier B (`Provenance Verified`)**: Backed by GitHub Immutable Releases, Artifact Attestations (Sigstore), Flathub Verified, or F-Droid listings.
  - **Tier C (`Direct from Source`)**: Anchored to immutable numeric `repository_id + owner_id` locks with continuous release monitoring.
  - **Freeze Sentinel**: Automatically freezes updates and pauses download links if it detects `owner_id` or `repository_id` changes, repository renames, same-tag digest tampering, version or timestamp regression, core installer size jumps (`> 300%`), password-protected/encrypted archive hints, or cross-registry hash mismatches.
- **Strict Zero-Inline CSP & Static Security**: Enforces a strict `<meta>` Content Security Policy (`script-src 'self'`, `style-src 'self'`, zero `'unsafe-inline'`), loads a `< 1 KB` same-origin `boot.js` before first paint for zero-FOUC rendering, namespaces `localStorage` keys with `<repo>:` to stay isolated on shared `*.github.io` origins, and locks the PWA manifest scope to `/<repo>/`.

---

## Local Development & Verification

Requires **Node.js >= 20** and **pnpm >= 9**.

```bash
# Install workspace dependencies
pnpm install

# Sync live GitHub Releases, trust signals & normalized icons
# Optional: set GITHUB_TOKEN for 5,000 req/hr API quota
pnpm sync

# Start local Astro dev server (/en/ and /zh/)
pnpm dev:web

# Build static site (supports RELDOCK_BASE=/reldock/ RELDOCK_SITE=https://user.github.io)
pnpm build:web

# Run full verification suite (typecheck, anti-monolith ESLint, unit tests, Stage 1 & Stage 2 gates)
pnpm verify:all
```

> **Local-only overlay:** `registry/local.private.yaml` is `.gitignore`d for personal local experiments and is never committed or deployed to GitHub Pages.

---

## Repository Map & Docs

- [`POLICY.md`](./POLICY.md) — Public inclusion policy, denylist, and takedown/security reporting
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — Current system architecture, security boundaries, and static gates
- [`docs/DESIGN.md`](./docs/DESIGN.md) — Original v2.2 product and design baseline archive (Chinese)
- [`registry/`](./registry/) — Curated `apps.yaml`, `categories.yaml`, and CI `denylist.yaml`
- [`packages/schema/`](./packages/schema/) — Shared Zod schemas for registry entries, lock state, and static API contracts
- [`packages/matcher/`](./packages/matcher/) — Deterministic Release asset lexical scorer and noise filter
- [`packages/exporters/`](./packages/exporters/) — Browser-compatible `.ubundle`, `Brewfile`, WinGet, Scoop, Flatpak, Obtainium, OPML, and short-ID URL hash exporters
- [`packages/pipeline/`](./packages/pipeline/) — GitHub sync, `repository_id + owner_id` sentinel, cross-registry SHA-256 verification, and 4-tier icon normalizer
- [`apps/web/`](./apps/web/) — Astro 5 static bilingual site (`/en/` and `/zh/`) with lightweight Preact islands
- [`scripts/`](./scripts/) — Stage 1 and Stage 2 verification gates, compliance checks, and line-limit audits
- [`.github/workflows/`](./.github/workflows/) — Isolated read-only PR check (`pr-check.yml`) and daily GitHub Pages deployment (`sync-and-deploy.yml`)

---

## Support

If RelDock saves you time, you can support ongoing maintenance on [Ko-fi](https://ko-fi.com/beingnoability) or [Afdian](https://afdian.com/a/BeingNoAbility).

## License

RelDock's source code and curated registry metadata are licensed under the [MIT License](./LICENSE). All third-party open-source applications indexed by RelDock remain subject to their respective upstream licenses.
