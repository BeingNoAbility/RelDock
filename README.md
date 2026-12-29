# RelDock

**Zero-cost, forkable cross-platform open-source app workbench** — track, verify, and ship your open-source apps across **Android, macOS, Windows, and Linux** on pure GitHub Pages (`USD 0.00 / month`).

**严格零成本、可一键 Fork 的个人跨四端开源软件工作台** —— 统一管理 Android / macOS / Windows / Linux 精选开源软件的官方下载入口、供应链透明校验、开页更新雷达与跨端装机清单，纯 GitHub Actions + GitHub Pages 托管，月成本 **USD 0**。

---

## 3-Step Zero-Config Fork Guide · 3 分钟零配置自建指南

No server, no database, no paid API, and **zero required repository secrets or variables** — GitHub Actions automatically derives your site URL and subpath (`/<repo>/` or `/` for `<owner>.github.io`).

无需服务器、数据库或付费 API，也**无需手工配置任何环境变量**：工作流会自动根据你的仓库名推导站点域名与子路径。

### Step 1 · Fork this repository / 一键 Fork 本仓库

Click **Fork** at the top right of GitHub.

### Step 2 · Edit `registry/apps.yaml` / 按 6 行极简模板维护你的软件清单

Keep the curated 44 apps or add/remove any OSI open-source app with official GitHub Releases — each entry only needs **6 minimal fields**:

```yaml
- id: localsend
  repo: localsend/localsend
  name: LocalSend
  categories: [file-transfer]
  i18n:
    en: "Send files over local Wi-Fi."
    zh: "局域网跨设备传文件。"
```

Optional fields (`ecosystems`, `notes`, `licenseOverride`, `assetOverrides`) can be added when needed. See [`registry/apps.yaml`](./registry/apps.yaml) and [`registry/categories.yaml`](./registry/categories.yaml) for full examples.

### Step 3 · Enable GitHub Pages / 开启 GitHub Pages 自动部署

1. Open **Settings → Pages → Build and deployment**.
2. Set **Source** to **GitHub Actions**.
3. Open the **Actions** tab and run **Sync & Deploy RelDock** once (it also runs automatically every day at `02:00 UTC` and on every push to `main`).
4. In ~3 minutes, your workbench is live at `https://<your-username>.github.io/<repo>/` (both `/zh/` and `/en/`).

> **Custom domain (optional):** Set repository variables `RELDOCK_SITE` (e.g. `https://apps.example.com`) and `RELDOCK_BASE` (`/`) under **Settings → Secrets and variables → Actions → Variables**.

---

## Key Highlights · 核心特性

- **Simple / Pro Progressive Mode（简单 / 专业双模式）**：默认大白话清爽卡片，一键原地展开 `SHA-256`、`brew`/`winget`/`scoop`/`flatpak` 一键命令、`obtainium://` 深链、跨源核验与默认关闭的自定义镜像校验下载命令（反 ClickFix）。
- **Explicit `OS · Arch` Switcher（显式设备切换）**：绕过浏览器 UA 冻结，精准匹配 `Mac（苹果芯片）` / `Mac（Intel）` / `Windows` / `安卓手机` / `Linux` 唯一推荐安装包。
- **Transparent 3-Tier Supply Chain Trust（三档客观信任卡）**：
  - **Tier A (`Cross-Registry Verified`)**：GitHub 原生 `digest` 与 Homebrew Cask / Scoop 独立清单 SHA-256 精确吻合；
  - **Tier B (`Provenance Verified`)**：GitHub Immutable Releases / Artifact Attestations / F-Droid / Flathub Verified；
  - **Tier C (`Direct from Source`)**：不可变 `repository_id + owner_id` 锚定 + 异常发版冻结哨兵（防 Repojacking、同 Tag 哈希篡改、体积突增与版本倒退）。
- **10ms Local Update Radar & My Stack（开页更新雷达与跨端装机单）**：单次拉取 `< 5 KB` gzip 的 `latest-versions.json` 在浏览器端 10ms 完成本地比对；支持一键导出 **UniGetUI `.ubundle` v2**（硬锁 `SkipHashCheck: false` 与 `CustomParameters: []`）、`Brewfile`、`winget-import.json`、`scoop`、`flatpak`、`Obtainium JSON`、`OPML` 与防钓鱼短 ID URL Hash 分享。
- **Strict Static Security（纯静态安全护栏）**：严格 `<meta>` CSP（零 `'unsafe-inline'`）、`< 1 KB` 同源 `boot.js` 零首屏闪烁、`<repo>:` 同源存储隔离、CI 图标本地 `96×96` WebP 归一化（零外链图标与 SVG XSS）。

---

## Local Development · 本地开发与核验

Requires **Node.js >= 20** and **pnpm >= 9**.

```bash
# Install workspace dependencies
pnpm install

# Sync live GitHub Releases, trust signals & normalized icons
# Optional: set GITHUB_TOKEN for 5,000 req/hr API quota
pnpm sync

# Start local Astro dev server (/zh/ and /en/)
pnpm dev:web

# Build static site (supports RELDOCK_BASE=/reldock/ RELDOCK_SITE=https://user.github.io)
pnpm build:web

# Run full verification suite (typecheck, anti-monolith ESLint, unit tests, Stage 1 & 2 gates)
pnpm verify:all
```

> **Local-only overlay:** `registry/local.private.yaml` is `.gitignore`d for personal local experiments and is never committed or deployed.

---

## Repository Map & Docs · 目录与文档索引

- [`POLICY.md`](./POLICY.md) — Public inclusion guidelines & prohibited categories（公开收录准则与合规负面清单）
- [`docs/DESIGN.md`](./docs/DESIGN.md) — Full product, security & engineering architecture design（完整架构设计方案 v2.2）
- [`registry/`](./registry/) — Curated `apps.yaml`, `categories.yaml`, and CI `denylist.yaml`
- [`packages/schema/`](./packages/schema/) — Shared Zod data & static API contracts
- [`packages/matcher/`](./packages/matcher/) — Deterministic Release asset lexical scorer & noise filter
- [`packages/exporters/`](./packages/exporters/) — Browser-compatible `.ubundle`, `Brewfile`, WinGet, Scoop, Flatpak, Obtainium, OPML & URL Hash exporters
- [`packages/pipeline/`](./packages/pipeline/) — GitHub sync, `repo_id + owner_id` lock sentinel, cross-registry SHA-256 verification & icon normalizer
- [`apps/web/`](./apps/web/) — Astro 5 static bilingual site + lightweight Preact islands
- [`.github/workflows/`](./.github/workflows/) — Read-only PR check (`pr-check.yml`) & daily GitHub Pages deployment (`sync-and-deploy.yml`)
