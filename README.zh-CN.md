[English](./README.md) | 简体中文

<p align="center">
  <img src="./apps/web/public/icon.svg" width="84" height="84" alt="RelDock Logo" />
</p>

<h1 align="center">RelDock</h1>

<p align="center">
  <strong>严格零成本、可一键 Fork 的跨平台开源软件工作台</strong> —— 基于纯 GitHub Actions 与 GitHub Pages，统一管理 <strong>Android、macOS、Windows、Linux</strong> 四端精选开源软件的官方下载入口、供应链透明校验、本地版本雷达与换机装机清单，月成本 <strong>USD 0.00</strong>。
</p>

---

## 3 步零配置自建指南

无需服务器、数据库或付费 API，也**无需手工配置任何密钥或环境变量** —— 工作流会自动根据你的仓库名推导站点域名、子路径（`/<repo>/`，若仓库名为 `<owner>.github.io` 则为 `/`）与浏览器存储命名空间前缀。

### 第 1 步 · 一键 Fork 本仓库

点击 GitHub 页面右上角的 **Fork** 按钮，将仓库复制到你的账号下。

### 第 2 步 · 编辑 `registry/apps.yaml` 维护软件清单

你可以直接使用内置的精选开源软件清单，或自由增删任何采用 OSI 开源协议且通过 GitHub Releases 发布官方安装包的软件。每条记录最少只需 **6 个基础字段**：

```yaml
- id: localsend
  repo: localsend/localsend
  name: LocalSend
  categories: [file-transfer]
  i18n:
    en: "Send files over local Wi-Fi."
    zh: "局域网跨设备传文件。"
```

需要补充常见平替检索词、官网、自定义白名单图标、包管理器映射、平台避坑提示或文件名匹配规则时，可按需添加可选字段（`alternativesTo`、`homepage`、`iconUrl`、`ecosystems`、`notes`、`license`、`licenseOverride`、`assetOverrides`）；也可按需维护可选的 [`registry/collections.yaml`](./registry/collections.yaml)，为「我的软件」页提供场景装机包一键导入（Fork 后可自由增删，缺失软件自动安全跳过）。完整示例见 [`registry/apps.yaml`](./registry/apps.yaml) 与 [`registry/categories.yaml`](./registry/categories.yaml)。

### 第 3 步 · 开启 GitHub Pages 自动部署

1. 进入仓库的 **Settings → Pages → Build and deployment**。
2. 将 **Source** 切换为 **GitHub Actions**。
3. 打开 **Actions** 标签页，手动触发一次 **Sync & Deploy RelDock**（此后每日 `02:00 UTC` 及每次推送到 `main` 分支都会自动同步并部署）。
4. 等待约 3 分钟，你的个人软件工作台就会上线于 `https://<你的用户名>.github.io/<仓库名>/`（同时提供 `/zh/` 与 `/en/` 两个语言入口）。

> **绑定自定义域名（可选）：** 如需绑定独立域名，在 **Settings → Secrets and variables → Actions → Variables** 中配置仓库变量 `RELDOCK_SITE`（例如 `https://apps.example.com`）与 `RELDOCK_BASE`（`/`）即可。
>
> **状态持久化分支（全自动）：** 每日同步会自动创建并维护独立孤儿分支 `reldock-state`（保存 `repo-locks.json` 与 `last-good-snapshot.json`），让 `main` 分支保持整洁且兼容分支保护规则，Fork 后无需任何手工配置。

---

## 核心特性

- **零成本纯 GitHub Pages 静态托管**：采用 Astro 5 真静态生成（SSG）并通过官方 `actions/deploy-pages` 发布，无后端、无数据库、无付费接口，持续运行成本严格为 **USD 0.00 / 月**。
- **简单 / 专业双模式**：默认以清爽大白话卡片展示官方原版下载与系统安装提示，普通用户零门槛上手；顶栏一键切换至**专业模式**后原地展开 `SHA-256` 校验码、`brew` / `winget` / `scoop` / `flatpak` 一键复制命令、带 HTTPS 回退的 `obtainium://` 深链、跨源哈希核验详情、VirusTotal 哈希直查外链，以及默认关闭的自定义弱网镜像校验下载命令（防范 ClickFix 社工风险）。
- **显式设备切换**：顶部常驻设备切换条，支持 `Mac（苹果芯片）`、`Mac（Intel）`、`Windows`、`Windows（ARM）`、`安卓手机`、`Linux`，绕过现代浏览器的 UA 冻结限制，直接命中当前设备最合适的单一官方安装包。
- **首页原地详情弹窗 + 全平台下载一览**：在首页点击任意软件卡片即可原地弹出详情窗口，快速查看支持系统、安装小贴士、收藏状态与专业命令行/校验信息，不打断浏览进度；进入完整详情页还可一览该软件支持的**全平台下载列表**，方便跨设备取包。
- **4 级零个人头像图标管道**：CI 构建期按严格优先级解析软件图标 —— ① 人工审核的白名单 `iconUrl` → ② 官方开源应用商店（Flathub AppStream → F-Droid）→ ③ 仅限 GitHub **组织（Organization）**头像，**严格拒收个人账号（User）头像** → ④ 确定性低饱和双字母圆角占位图 —— 最终全部归一化为本地 `96×96` WebP 图片随站打包，彻底消除第三方外链裂图与 SVG XSS 风险。
- **「我的软件」内联即时搜索与 10ms 版本雷达**：在「我的软件」页面内置卡片式即时搜索框，支持 `↑↓` / `Enter` / `Esc` 键盘操作即搜即加；开页仅拉取单个 `< 5 KB`（gzip 后）的 `latest-versions.json`，约 10ms 在浏览器本地完成版本比对，全程零 GitHub API 调用；支持防钓鱼短 ID 链接分享、本地 JSON 备份，以及 **UniGetUI `.ubundle` v2**（强制锁定 `SkipHashCheck: false` 与 `CustomParameters: []`）、`Brewfile`、`winget-import.json`、`scoop`、`flatpak`、`Obtainium JSON` 与 `OPML` 跨端批量装机导出。
- **三档供应链透明校验与异常冻结哨兵**：
  - **Tier A（跨源哈希已核对）**：GitHub 原生 `SHA-256` 摘要与 Homebrew Cask 或 Scoop 独立清单在相同版本号与完全一致的发布文件链接下精确吻合。
  - **Tier B（构建溯源已验证）**：具备 GitHub 不可变发布（Immutable Releases）、构件证明（Artifact Attestations / Sigstore）、Flathub Verified 或 F-Droid 官方收录背书。
  - **Tier C（官方仓库直发）**：锚定不可变数字主键 `repository_id + owner_id`，并持续接受异常发布监控。
  - **异常冻结哨兵**：一旦检测到仓库所有者转移（`owner_id` 变更）、仓库 ID 变化或改名、同一 Tag 资产哈希被篡改、版本号或发布时间倒退、核心安装包体积单次突增 `> 300%`、发布说明/文件名出现加密压缩包密码提示或跨源哈希冲突，立即冻结更新并暂停下载链接，等待人工核查。
- **严格零内联 CSP 安全护栏**：页面启用严格 `<meta>` 内容安全策略（`script-src 'self'`、`style-src 'self'`，零 `'unsafe-inline'`）；首绘前通过 `< 1 KB` 同源外链 `boot.js` 完成设备与模式还原，实现零闪烁渲染；所有 `localStorage` 键名强制带 `<repo>:` 前缀隔离同源 `*.github.io` 站点数据，并将 PWA 清单作用域锁定在 `/<repo>/`。

---

## 本地开发与验证

运行环境要求：**Node.js >= 20**、**pnpm >= 9**。

```bash
# 安装工作区依赖
pnpm install

# 同步上游 GitHub Releases、供应链信任信号与归一化本地图标
# 可选：设置 GITHUB_TOKEN 以获取 5,000 次/小时 API 额度
pnpm sync

# 启动本地 Astro 开发服务器（访问 /zh/ 与 /en/）
pnpm dev:web

# 构建静态站点（支持通过 RELDOCK_BASE=/reldock/ RELDOCK_SITE=https://user.github.io 指定路径）
pnpm build:web

# 运行全套验证门禁（类型检查、防巨石 ESLint、单元测试、Stage 1 与 Stage 2 验收门禁）
pnpm verify:all
```

> **本地私有叠加（可选）：** `.gitignore` 已忽略 `registry/local.private.yaml`，仅用于个人本地预览调试，永不提交入库，也不会部署到公开 GitHub Pages。

---

## 目录与文档索引

- [`POLICY.zh-CN.md`](./POLICY.zh-CN.md) — 公开收录准则、明文禁收清单与下架/安全反馈通道
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — 现行系统架构、安全护栏与静态门禁说明（英文）
- [`docs/DESIGN.md`](./docs/DESIGN.md) — v2.2 立项历史产品与架构设计归档
- [`registry/`](./registry/) — 精选软件清单 `apps.yaml`、分类表 `categories.yaml` 与 CI 拦截表 `denylist.yaml`
- [`packages/schema/`](./packages/schema/) — 共享 Zod 数据结构与静态 API 契约定义
- [`packages/matcher/`](./packages/matcher/) — 确定性 Release 安装包词法打分器与噪声资产过滤器
- [`packages/exporters/`](./packages/exporters/) — 浏览器端 `.ubundle`、`Brewfile`、WinGet、Scoop、Flatpak、Obtainium、OPML 与短 ID 分享链接导出器
- [`packages/pipeline/`](./packages/pipeline/) — GitHub 同步引擎、`repository_id + owner_id` 冻结哨兵、跨源 SHA-256 互证与 4 级图标归一化管道
- [`apps/web/`](./apps/web/) — Astro 5 中英双语静态站点（`/zh/` 与 `/en/`）及轻量 Preact 交互岛
- [`scripts/`](./scripts/) — Stage 1 / Stage 2 验证脚本、合规拦截自测与文件行数门禁审计
- [`.github/workflows/`](./.github/workflows/) — 无特权只读 PR 检查（`pr-check.yml`）与每日 GitHub Pages 自动部署（`sync-and-deploy.yml`）

---

## 赞助支持

如果 RelDock 帮您省下了找包与维护清单的时间，欢迎通过 [爱发电](https://afdian.com/a/BeingNoAbility) 或 [Ko-fi](https://ko-fi.com/beingnoability) 支持项目持续维护。

## 开源协议

RelDock 本项目的源代码与元数据清单采用 [MIT 许可证](./LICENSE) 开源。本站所索引的各款第三方开源软件均继续遵循其各自上游项目的开源协议。
