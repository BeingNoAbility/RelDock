# RelDock Architecture (Current v2.9+)

> For the original project design rationale, see [`docs/DESIGN.md`](./DESIGN.md) (v2.2 Historical Baseline, Chinese).

RelDock is a zero-cost, forkable cross-platform open-source app workbench built as a pure static site on GitHub Pages (`USD 0.00 / month`) with zero backend servers, databases, or paid APIs.

## 1. Monorepo Package Layering

Dependencies form a strict unidirectional DAG enforced by ESLint (`import-x/no-restricted-paths`, `import-x/no-cycle`):

```text
packages/schema  ──▶  packages/matcher    ──▶  packages/pipeline  ──(static JSON)──▶  apps/web
                 └──▶  packages/exporters  ────────────────────────(browser-safe)──▶  apps/web
```

- **`packages/schema`**: Shared Zod schemas for registry YAML, lock/snapshot state, and versioned static API contracts (`api/v1/*`).
- **`packages/matcher`**: Deterministic Release asset noise filter and lexical scorer (declarative `assetOverrides` take precedence over heuristics).
- **`packages/exporters`**: Browser-compatible exporters for UniGetUI `.ubundle` v2 (hard-locked `SkipHashCheck: false`, `CustomParameters: []`), `Brewfile`, WinGet, Scoop, Flatpak, Obtainium JSON, OPML, and short-ID share hashes.
- **`packages/pipeline`**: GitHub Releases sync, supply-chain verification, anomaly sentinel, and local WebP icon normalizer.
- **`apps/web`**: Astro 5 bilingual true SSG (`/zh/`, `/en/`) with lightweight Preact islands, communicating with `packages/pipeline` strictly through static JSON contracts.

## 2. Zero-Backend GitHub Pages & Subpath Isolation

- **Deployment**: Built via Astro SSG and deployed through `actions/deploy-pages`. `RELDOCK_BASE` and `RELDOCK_SITE` are auto-derived from the fork repository or overridden for custom domains.
- **Zero-FOUC + Strict CSP**: Every HTML page enforces a `<meta>` Content Security Policy (`script-src 'self'`, `style-src 'self'`, zero `'unsafe-inline'`). A `< 1 KB` same-origin `boot.js` runs before first paint to set `html[data-target]` and `html[data-mode]` so CSS renders the active device and Simple/Pro mode without flash.
- **Shared-Origin Isolation**: Because `*.github.io/*` sites share an origin, all `localStorage` keys are prefixed with `<repo>:`, and both `manifest.webmanifest` (`id`, `scope`, `start_url`) and `sw.js` (`BASE`, `CACHE_PREFIX`) are locked to `/<repo>/`.

## 3. State Branch & Sync Resilience

- **`reldock-state` Orphan Branch**: Daily sync workflows persist `repo-locks.json` and `last-good-snapshot.json` on a dedicated orphan branch, keeping `main` clean and branch-protection compatible with zero fork setup.
- **Per-App Resilience & Circuit Breaker**: For existing apps, transient upstream errors or 404s fall back to `last-good-snapshot.json` (preserving lock continuity) up to the global circuit-breaker limit; `GitHubRateLimitError`, `DenylistBlockedError`, newly added repos without a prior baseline, and circuit-breaker trips fail fast and block CI.
- **API Quota Model**: GitHub Actions' default `GITHUB_TOKEN` provides `1,000 req/hr`, leaving generous headroom for daily catalog syncs. Large forks can optionally supply a personal Fine-Grained PAT (`5,000 req/hr`) without code changes.

## 4. Supply-Chain Security & Asset-Level Trust

- **Fail-Closed Freeze Sentinel**: Each app pins immutable numeric `repository_id` and `owner_id`. Owner transfers, repo renames, same-tag digest tampering, version/timestamp regressions, anomalous installer size jumps (`> 300%`), encrypted archive hints, or cross-registry hash mismatches immediately freeze the entry—suppressing all direct downloads, package commands, launchers, checksums, and release notes across SSR and islands.
- **3-Tier Trust & Asset-Level Cross-Registry Scope**:
  - **Tier A**: GitHub native `SHA-256` matches Homebrew Cask or Scoop on identical version + asset URL. Each verified check records `verifiedAssetNames` and `verifiedPlatforms`; Simple mode keeps a calm release-level indicator while Pro mode explicitly distinguishes whether the currently selected installer or another platform/variant in the release was cross-verified.
  - **Tier B**: Backed by GitHub Immutable Releases, Sigstore Artifact Attestations, Flathub Verified, or F-Droid.
  - **Tier C**: Direct from pinned official repository with continuous sentinel monitoring.
- **4-Tier Icon Normalizer**: Resolves icons via allowlisted `iconUrl` -> Flathub/F-Droid -> GitHub Organization avatars (personal `User` avatars rejected) -> deterministic monogram fallback. Before `sharp()` WebP normalization, a strict two-channel buffer gate admits only exact raster magic headers (PNG/JPEG/WebP/GIF) or pure UTF-8 SVG free of NUL/UTF-16/SVGZ, scripts, event handlers, entities, and external `<image>`/`<use>` links.

## 5. Client Workbench, Search & Launchers

- **Zero-Dep Fuzzy Search & Local Update Radar**: Catalog filtering and **My Apps** inline quick-add run purely client-side with zero search libraries. Update checks fetch one static `latest-versions.json` and diff against local saved tags in milliseconds with zero GitHub API calls.
- **Allowlisted External Launchers & Safe Sharing**: External app links (`unigetui://`, `obtainium://`, `appstream://`, `githubstore://`) use strict allowlists and safe HTTPS/detail-page fallbacks. Share links encode only catalog short IDs + escaped plain-text titles (with local SVG QR generation and JSON backup). Personal mirror commands are opt-in and bind official `SHA-256` verification (anti-ClickFix).
- **Linux & Multi-Variant Reachability**: The top device bar stays compact, while detail pages expose a conditional `Linux (ARM64)` row in All Platforms alongside a collapsed-by-default All Packages disclosure in Simple mode.

## 6. Restrained SWR PWA

`apps/web/src/pages/sw.js.ts` emits a zero-dependency, `< 100`-line Service Worker (`CACHE_PREFIX + "v2"`) scoped strictly to `BASE`:
- **Network-First**: HTML navigations and `api/v1/*` (fresh releases when online, cached fallback offline).
- **Cache-First**: Content-hashed `_astro/*` build bundles only.
- **Stale-While-Revalidate (`event.waitUntil`)**: Unhashed `/icons/*` and `STATIC` shell assets (`boot.js`, `manifest.webmanifest`, app icons) return cached hits immediately while refreshing in the background; `v2` activation automatically sweeps prior `CACHE_PREFIX` caches without touching sibling GitHub Pages repos.

## 7. Static Quality & Security Gates

- **Anti-Monolith ESLint**: Enforces per-file non-blank LOC caps, function length (`<= 60`), cyclomatic complexity (`<= 12`), layer import boundaries, zero cycles, and custom bans on `innerHTML`/`dangerouslySetInnerHTML`/`set:html`.
- **Verification Pipeline**: `pnpm verify:all` runs `typecheck`, `lint`, `vitest`, `verify:stage1`, and `verify:stage2`; post-build `pnpm verify:web` runs standalone (and is chained into `pnpm verify:release` and deployment workflows) to audit built HTML for CSP, zero inline scripts/styles, zero nested `<a>`, zero frozen download leaks, JS gzip budgets, manifest/SW invariants, and subpath integrity.
