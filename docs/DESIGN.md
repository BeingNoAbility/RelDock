# RelDock 产品与技术架构设计方案（Design Doc v2.2 · 历史基线归档）

> **文档状态**：**v2.2 立项历史设计归档（Historical Baseline）** — 本文保留项目立项阶段的原始设计脉络；当前 v2.9+ 现行系统架构、安全护栏与静态部署流请参阅 [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md)。  
> **评审背书**：经产品、系统安全、独立开发三位常驻架构委员多轮盲测质证与首席架构师终审收敛，并按发起人全部拍板定型  
> **核心定位**：**严格 USD 0/月、纯 GitHub Pages 托管、可一键 Fork 的个人跨四端开源软件工作台（Web-First + 真 Zero-Backend GitOps + 清爽大白话双模式）**

---

## 1. 产品定位、边界与合规准则（Vision, Guardrails & Policy）

### 1.1 一句话定位
- **English**: *RelDock — A zero-cost, forkable cross-platform workbench to track, verify, and ship your open-source apps across Android, macOS, Windows, and Linux.*
- **中文**：*RelDock — 严格零成本、可一键 Fork 的个人跨四端开源软件发现、可信校验、更新雷达与装机编排工作台。*

### 1.2 生态位：做原生生态的上游工作台，绝不重造安装器
截至 2026 年，本地安装与更新执行层已有极强成品：**UniGetUI**（2026.3 被 Devolutions 收购，已覆盖 Windows / macOS / Linux 主流包管理器并支持 `.ubundle`）、**Komi Store**（原 *GitHub Store*，~27k Stars，KMP 覆盖四端 Forge Releases）以及 **Obtainium**（20.6k Stars，Android 直追标杆）。与此同时，平台端封锁也在急剧收紧（2026.9–2027 Google Android Developer Verification、macOS Sequoia 15+ 移除右键绕过 Gatekeeper、Windows SmartScreen、Ubuntu 移除 FUSE2）。

因此 RelDock 的生态位极其清晰：
1. **先让自己极好用**：从发起人自己高频使用的 **30–50 款**跨平台开源软件起步，统一管理四端入口、开页即看新版、换机一键导出全平台装机单。
2. **借力上游与下游生态**：不写任何系统安装器，把安装与持续更新路由给 `winget` / `scoop` / `brew` / `flatpak` / `UniGetUI (.ubundle)` / `Obtainium`；用统一跨端实体打通它们彼此割裂的单机清单。
3. **无推广焦虑的自然传播（Forkable Workbench）**：整个工作台跑在单个 GitHub 仓库 + 免费 GitHub Pages 上。路过的极客觉得好用，直接 **Fork → 改自己的 `registry/apps.yaml` → 开启 GitHub Pages**，3 分钟就能拥有自己的零成本个人应用市场。

### 1.3 明确的非目标（Non-Goals，坚决防蔓延）
1. **不做四端原生 GUI 安装客户端**：彻底远离四端安装包维护地狱、苹果/微软高额代码签名税与 OS 侧载政策对抗。
2. **不自建二进制代理、镜像或文件托管**：绝不中转安装包流量，避免带宽账单与分发责任。
3. **不接入后端数据库、服务器或付费 API**：砍掉 Cloudflare Pages / R2 / D1、账号体系、服务端邮件/Webhook 推送；**砍掉 VirusTotal Public API 后台集成**（其 ToS 严禁商用/产品化接入，付费入门版约 USD 5,000/年）。
4. **首期不做自动化 LLM 流水线与重型 pSEO**：30–50 款自用软件直接在 YAML 中维护精炼中英一句话简介，达成 **严格 USD 0/月** 且首期零 Prompt Injection 攻击面（仅在未来扩容至数百款时再按需开启沙箱 LLM）。
5. **首期不做“任意未收录 GitHub URL 实时体检”**：避免共享 NAT IP 匿名直调 GitHub API 首次 403、避免向访客索要个人 PAT 破坏信任、避免未核验仓库 XSS 风险。

### 1.4 公开仓库 100% 纯净合规准则（`POLICY.md`）
为保护公开主仓库、GitHub 账号安全与长期心安，**坚决采用“公开仓库 100% 明文禁收”，严禁采用“仓库保留但前端默认隐藏”的掩耳盗铃做法**（公开 Git 仓库与提交历史全网可检索，隐藏开关既无保护作用又污染历史）：

- **明文禁收负面清单**（不进公开仓库、不进 Git 历史）：
  1. 科学上网 / 翻墙代理客户端及节点、订阅工具；
  2. 破解软件、盗版激活工具与侵权分发包；
  3. 灰色爬虫、恶意/窃密类敏感工具及无公开源码的不明闭源二进制。
- **清晰划界（不误伤正常软件）**：
  - 全球主流应用商店均合法分发的开源局域网/协作/效率软件（如 `LocalSend`、`Syncthing`、`RustDesk` 等）属于常规软件，正常收录。
- **自动化拦截防误收**：
  - CI 构建与校验脚本内置关键词/Topic 拦截清单，命中直接阻断构建，防止手误或未来外部 PR 混入。
- **本地私有隔离留口（可选）**：
  - 在 `.gitignore` 中预留 `registry/local.private.yaml`，仅支持个人在本地 `pnpm dev` 预览时按需叠加，**永不提交入 Git、永不部署至公开 GitHub Pages**。

---

## 2. 核心用户体验与功能设计（Personal-First UX Spec）

### 2.1 显式 `OS · Arch` 切换胶囊（根治浏览器 UA 冻结）
现代浏览器实行 UA 冻结（macOS Safari / Firefox 在 Apple Silicon 上依然上报 `Intel Mac OS X 10_15_7` 且不支持 `userAgentData`；Android 浏览器也拿不到准确 CPU ABI）。
- 页面顶部常驻醒目的 **`OS · Arch` 切换胶囊**（如 `macOS · Apple Silicon`、`macOS · Intel`、`Windows · x64`、`Windows · arm64`、`Android · arm64-v8a`、`Linux · AppImage (x64)`）。
- 首次访问基于可用信号做合理预填并给出确认提示，用户一键确认后持久化在带仓库命名空间的 `localStorage` 中，全站详情页与装机单联动切换。

### 2.2 软件详情页四大核心模块

1. **双语精炼卡片与避坑提示**
   - 应用图标、中英一句话定位、支持的平台标签、开源协议（标注是否 OSI 认可）、分类标签与官网链接。
   - **社区/个人沉淀的 OS 避坑卡**：按平台显示简明实操提示（例如 macOS 未公证应用的系统设置放行与 `xattr` 说明、Windows SmartScreen 说明、Ubuntu 22.04/24.04 AppImage 需 `libfuse2t64` 说明）。
   - 最新版本 tag、发布日期、GitHub Release 原文链接与精简变更摘要。

2. **四合一交付调度区（反 ClickFix 安全设计）**
   - **主链路（默认展示，绝对安全）**：
     - **官方原生包管理 / 追更入口（优先）**：
       - Windows：`winget install --id ...` / `scoop install ...` 一键复制；
       - macOS：`brew install --cask ...` 一键复制；
       - Linux：`flatpak install flathub ...` 一键复制；
       - Android：带 **HTTPS Fallback** 的 `obtainium://app/<encoded-json>` 深链（附精准 APK 匹配配置，避免裸 `add` 在多 APK 仓库失配或桌面端死链）+ F-Droid / IzzyOnDroid 收录状态。
     - **官方 Release 精准直链**：按当前所选 `OS · Arch` 高亮唯一推荐二进制文件、体积与 GitHub 原生 `SHA-256 digest`（一键复制），同平台多变体资产折叠在“备选包”中防止错选。
   - **高级 / 极客弱网模式（默认折叠关闭，防 ClickFix 社工反噬）**：
     - 鉴于 2024–2026 **ClickFix** 攻击泛滥，**主链路严禁向普通用户推送裸 PowerShell 下载脚本**，也严禁在前端无校验裸拼第三方公共代理链接（防 MITM 投毒）。
     - 仅在用户主动展开“高级 / 自定义下载镜像（面向企业内网镜像或跨区弱网）”并确认风险提示后，允许填写个人镜像 URL 前缀（仅存本地 `localStorage`），并生成**绑定官方 `SHA-256 digest` 的本地校验下载命令**，实现“传输链路零信任、落盘文件密码学可信”。

3. **透明三档供应链信任卡（Trust Scorecard）**
   - 仅呈现可复核的客观事实，绝不做“本平台担保安全无毒”的主观背书：
     - **Tier A — 跨源哈希互证（`Cross-Registry Verified`）**：GitHub 原生 `digest` 与 Homebrew Cask / Scoop 独立审核清单中的 SHA-256 精确吻合；
     - **Tier B — 构建溯源 / 不可变发布（`Provenance Verified`）**：启用 GitHub **Immutable Releases**（2025.10 GA）、具备 **Artifact Attestations（Sigstore）**、或被 F-Droid / Flathub Verified 收录；
     - **Tier C — 上游直发（`Direct from Source`）**：锚定不可变 `repository_id + owner_id` + 具备原生 `digest` + 异常发版冻结哨兵监控正常。
   - **零成本查毒入口**：基于已知 `SHA-256` 提供直达 `https://www.virustotal.com/gui/file/{sha256}` 的外链（零 API 配额、零合规风险）。

4. **外链与生态小挂件**
   - 自动生成静态 **SVG 状态徽章**（接受 GitHub Camo 缓存，作为静态跳转挂件）与单软件静态 **Atom/RSS 更新源**。

### 2.3 无后端留存核心：开页更新雷达 + 跨端装机单（My Stack）

1. **本地差量更新雷达（解决 95% 用户不用 RSS 的痛点）**
   - CI 每次同步顺带输出一份极小静态文件 `latest-versions.json`（50 款软件 gzip 后 `< 5 KB`，即使扩到 1,000 款也仅 `10–40 KB`）。
   - 用户在网页里勾选自己已装/关注的软件并标记当前版本（存于 `localStorage`）；每次重新打开页面（或通过轻量 PWA 主屏快捷方式打开，不做服务端后台 Push），前端在 **10ms 内零 GitHub API 调用完成本地 Diff**，直接置顶高亮“你有 N 款软件发布了新版本”。
   - 同时保留静态 **Atom/RSS** 与 **OPML** 导出，并引导极客一键前往上游仓库设置 GitHub 原生 `Watch → Custom → Releases` 免费邮件提醒。

2. **跨端装机单（My Stack）与跨系统翻译导出**
   - 用户按规范化 App 实体组装清单，可针对不同目标设备一键导出：
     - **Windows**：**UniGetUI `.ubundle`（`export_version: 2` JSON，强制硬锁 `SkipHashCheck: false` 与 `CustomParameters: []` 防配置注入）**、`winget-import.json`、`scoop` 命令清单；
     - **macOS**：`Brewfile`；
     - **Android**：**Obtainium 批量导入 JSON**（兼容 Komi Store 导入格式）；
     - **Linux**：`flatpak` 批量命令；
     - **订阅与备份**：`OPML` 订阅包 + 本地 JSON 配置导入/导出（防清浏览器缓存丢失）。
   - **零后端安全分享（URL Hash）**：
     - 分享链接将装机单编码进 URL Hash，**严格限定仅允许编码站内已收录软件的不可变短 ID 列表**（+ 极短且严格转义的纯文本标题，设数量上限），**严禁携带外部 URL、富文本或自定义命令模板**，彻底堵死钓鱼与变相 ClickFix 滥用。

---

## 3. 系统总体架构与纯 GitHub Pages 工程规范

### 3.1 零成本纯静态架构图

```mermaid
flowchart TD
    subgraph Repo["单一 GitHub 仓库 (可一键 Fork)"]
        R1["registry/apps.yaml (30-50 款精选起步)"]
        R2["POLICY.md 与 CI 负面清单校验"]
        R3["packages/matcher + packages/pipeline"]
        R4["apps/web (Astro 双语真 SSG)"]
    end

    subgraph Actions["GitHub Actions (每日定时 Cron / Push 触发)"]
        A1["合规模板预检 (阻断禁收类别)"]
        A2["GitHub Releases 同步 + repo_id/owner_id 钉扎"]
        A3["异常发版冻结哨兵 + 资产打分器"]
        A4["可选 Week 2: Brew Cask / Scoop JSON 跨源哈希互证"]
        A5["生成静态产物: catalog / latest-versions / RSS / SVG"]
        A6["Astro 真 SSG 构建 (参数化 baseUrl)"]
    end

    subgraph Pages["GitHub Pages (actions/deploy-pages)"]
        P1["https://user.github.io/repo/en/ 与 /zh/"]
        P2["静态 Open JSON API + latest-versions.json"]
        P3["静态 Atom/RSS + SVG Badges"]
    end

    subgraph Client["纯浏览器端 (严格 Zero-Backend)"]
        C1["显式 OS/Arch 胶囊 + repo: 前缀 localStorage"]
        C2["10ms 本地差量更新雷达"]
        C3["跨端装机单导出 (.ubundle / Brewfile / Obtainium / URL Hash)"]
    end

    R1 --> A1
    R2 --> A1
    A1 --> A2
    R3 --> A2
    A2 --> A3
    A3 --> A4
    A4 --> A5
    A5 --> A6
    R4 --> A6
    A6 --> P1
    A6 --> P2
    A6 --> P3
    P1 --> C1
    P2 --> C2
    P2 --> C3
```

### 3.2 纯 GitHub Pages 必须落死的 5 条工程硬约束

| 约束项 | 具体落盘规则 | 规避的坑 |
| --- | --- | --- |
| **1. 部署通道与限额** | 必须使用官方 **`actions/deploy-pages`** 部署，严禁使用传统 `gh-pages` 分支推送；首期砍掉截图轮播与图床，图标在 CI 期统一转为 `96px` 本地 WebP，静态总包控在 `< 30 MB` | 绕过传统分支部署 10 次/小时的限制；远离 1 GB 站点体积与 100 GB 月流量软限，且杜绝运行时外链图标裂图与 SVG XSS |
| **2. 同源隔离（极关键）** | 同一账号下所有 `*.github.io/*` 站点共享浏览器 Origin。**所有 `localStorage` 键名强制加 `<repo>:` 前缀**（如 `reldock:stack`、`reldock:env`）；**PWA `manifest.webmanifest` 的 `scope` 与 `start_url` 死锁 `/<repo>/`** | 防止与其他 GitHub Pages 项目发生本地存储覆盖、数据串台或 Service Worker 越权劫持 |
| **3. 真 SSG + 参数化 `base`** | 用 Astro 输出实体静态 HTML（绝不用 SPA `404.html` 假路由）；`baseUrl`、`canonical`、`sitemap.xml`、RSS 链接、静态资源路径全部读取单一配置变量 | 解决 GitHub Pages 子路径 `/<repo>/` 404 问题；支持随缘 SEO 正常收录，且未来若绑自定义域名只需改 1 行配置 |
| **4. 响应头与缓存现实** | GitHub Pages 不支持自定义 HTTP 响应头，必须在 HTML 模板中写入严格 **`<meta http-equiv="Content-Security-Policy">`**；前端逻辑默认接受 Fastly CDN 约 10 分钟的默认缓存延迟 | 补齐静态站 XSS 防线；不写依赖实时无缓存响应的脆弱交互 |
| **5. 零被墙外部依赖** | 禁止加载 Google Fonts 或第三方不稳定 CDN JS/CSS，字体使用系统现代字体栈，图标/CSS 全部本地内联或随站静态打包 | 保证全球及弱网环境打开稳定不卡白屏 |

### 3.3 技术栈与真实月度成本账

- **技术栈**：**TypeScript + pnpm Monorepo**（`packages/schema`、`packages/matcher`、`packages/exporters`、`packages/pipeline`、`apps/web`）+ **Zod** + **Astro 5（真 SSG）** + **Tailwind CSS** + **极轻 Preact 交互岛**（仅用于 `OS · Arch` 切换、更新雷达 Diff、装机单组装与导出）。
- **月度固定成本**：
  - GitHub 公开仓库 + GitHub Actions（日更 30–200 仓库仅消耗几十次 API 调用，冗余 > 50 倍）：**USD 0**
  - GitHub Pages 全球静态托管：**USD 0**
  - 域名 / Cloudflare / 数据库 / LLM API：**USD 0**
  - **合计**：**严格 USD 0.00 / 月**。

---

## 4. 核心数据引擎、资产解析与安全护栏规格

### 4.1 极简同步策略（拒绝 MVP 过度工程）
- **不可变主键防 Repojacking**：同步后立即记录并锁定 GitHub 不可变数值 **`repository_id` + `owner_id`**。一旦发现 `owner_id` 变更（仓库转移）、`nameWithOwner` 改名或历史同 Tag 资产被替换，自动置入**冻结态**停止覆盖线上数据，并产出告警。
- **同步节奏**：首期 30–200 款软件直接由单套定时 GitHub Actions 日更（GitHub Actions 默认 `GITHUB_TOKEN` 限额为 **`1,000 req/hr`**，足以稳定支撑 250+ 款软件；超大规模 Fork 可选配个人 Fine-Grained PAT 或 GitHub Enterprise Cloud 提升至 `5,000 req/hr`）；仅在未来目录突破 2,000 款时，再平滑升级为 GraphQL Alias 批量查询 + `If-None-Match (ETag 304)` + 分层轮询。

### 4.2 确定性 Release 资产匹配器（Matcher Spec）
优先级从高到低：**`apps.yaml` 声明式正则覆盖 > 通用启发式打分器 > 备选包折叠展示**。

1. **噪声资产硬过滤（Drop List）**：自动丢弃 `.sha256`、`.sha512`、`.md5`、`.sig`、`.asc`、`.minisig`、`.sbom`、`.intoto.jsonl`、`.blockmap`、`.zsync`、`latest*.yml`、`.dSYM`、`.pdb`、`Source code`。
2. **词法打分维度**（满分 `1.00`）：
   - **Android**：`.apk`（`+0.50`）+ 明确 ABI `arm64-v8a`/`armeabi-v7a`/`x86_64`/`universal`（`+0.35`）+ 优先 `foss`/`universal`；命中 `unsigned`/`debug` 降权 `-0.50`。
   - **macOS**：`.dmg`/`.pkg`（`+0.55`）或含 `mac`/`darwin`/`osx` 的 `.zip`（`+0.40`）+ 明确架构 `arm64`/`aarch64`/`apple-silicon`/`x86_64`/`x64`/`universal`（`+0.35`）。
   - **Windows**：`.msi`/`.msix`/`.exe`（`+0.50`）或含 `win`/`windows` 的 `.zip`/`.7z`（`+0.35`）+ 架构 `x64`/`amd64`/`arm64`/`x86`（`+0.30`）+ 区分 `setup`/`installer` 与 `portable`（`+0.15`）。
   - **Linux**：`.AppImage`（`+0.55`）、`.deb`/`.rpm`（`+0.50`）+ 架构 `x86_64`/`amd64`/`arm64`/`aarch64`（`+0.35`）。
3. **严选门禁**：置信度 `>= 0.85` 且同 `(os, arch)` 得分最高者高亮推荐；其余同平台变体折叠展示供手工挑选；命名极度混乱的仓库在 `apps.yaml` 中配 3 行正则覆盖即可，不污染主逻辑。

### 4.3 跨源 SHA-256 哈希交叉核验防误报规范（Week 2 轻量增量）
读取现成的轻量 JSON 注册表——**Homebrew Cask（`formulae.brew.sh/api/cask.json`）**与 **Scoop（`ScoopInstaller/Extras`）**（海量 WinGet YAML 留待未来规模化后再接），按以下**防误报铁律**执行比对：
- **严格前提**：因 GitHub 原生 `ReleaseAsset.digest` 仅覆盖 **2025-06-03** 之后上传的资产（旧资产为 `null`），且 Homebrew Cask 存在 `:no_check`、外部非 GitHub 下载源及版本同步滞后，**仅当满足以下全部 3 个条件时才执行哈希比对**：
  1. 版本号规范化一致；
  2. 下载 URL 精确匹配同一 GitHub Release Asset；
  3. 双方 SHA-256 均非空且非 `:no_check`。
- **状态裁决**：
  - 精确一致 → 授予 **`Cross-Registry Verified`** 徽章；
  - 版本滞后 / `null` / `:no_check` → 仅展示中性状态（“同步中 / 暂未覆盖”），**绝不误报风险**；
  - **同 URL 且双哈希非空但发生冲突** → 立即触发**高危冻结告警**，阻断自动发布等待人工核查。

### 4.4 异常发版冻结哨兵与工程安全红线
1. **异常发版冻结哨兵（自动阻断脏发版）**：触发以下任一条件自动沿用上一安全版本并输出构建告警——`owner_id` 变更、同一 `tag` 下资产 `digest` 突变、版本号异常倒退、核心安装包体积单次突增 `> 300%`、出现带密码加密压缩包提示。
2. **无特权隔离 CI（吸取 `winget-pkgs` Zero-Click PAT 泄露教训）**：任何 PR 校验作业严禁携带高权限 Token 请求非 GitHub 官方域名，所有下载域名白名单锁死 GitHub 官方域。
3. **未来扩展安全预留（Phase 2 若开启 IssueOps / LLM 时强制生效）**：
   - IssueOps 严禁在 `run:` 中直接拼接 `${{ github.event.issue.body }}`（防命令注入），必须校验打标者为 `OWNER/MAINTAINER`，**仅自动开 PR、严禁自动 Merge**；
   - LLM 摘要必须运行于无工具纯文本沙箱，强制 Zod Schema 校验并剥离一切非白名单外链，且经 PR Diff 留痕抽审。

---

## 5. 核心数据结构与静态产出契约（Schema & Static API）

### 5.1 极简人工/Fork 配置入口：`registry/apps.yaml`
设计目标：**每款软件只需 8–15 行极简 YAML**，让你自己和未来 Fork 的极客 30 秒就能加进一款新软件：

```yaml
- id: localsend
  repo: localsend/localsend
  name: LocalSend
  categories: [file-transfer, productivity]
  i18n:
    en: "Free, open-source AirDrop alternative over local Wi-Fi."
    zh: "免费开源的跨平台局域网文件互传工具（全平台 AirDrop 平替）。"
  ecosystems:
    homebrewCask: localsend
    winget: LocalSend.LocalSend
    scoop: extras/localsend
    flathub: org.localsend.localsend_app
    fdroid: org.localsend.localsend_app
  notes:
    macos: "未公证时可在系统设置 -> 隐私与安全性中放行。"
  # 可选：仅当默认打分器无法精准匹配奇葩文件名时填写
  assetOverrides:
    android: ".*arm64.*\\.apk$"
```

### 5.2 构建期生成的标准静态数据与 API（托管于 GitHub Pages）
- `/{base}/api/v1/catalog.min.json` — 全站轻量索引（供前端客户端瞬时搜索与过滤）
- `/{base}/api/v1/latest-versions.json` — 极简版本映射表（`{ id: { tag, publishedAt, url } }`，供开页 10ms 本地更新雷达使用）
- `/{base}/api/v1/apps/{id}.json` — 单款软件完整结构化档案（含 `repoDatabaseId`、`ownerId`、匹配资产、`digest`、信任等级与原生包管理映射）
- `/{base}/api/v1/badges/{id}.svg` — 静态 SVG 状态徽章
- `/{base}/api/v1/feeds/{id}.xml` & `/{base}/api/v1/feeds/all.xml` — 静态 Atom/RSS 更新源

---

## 6. 推荐 Monorepo 目录规划（暂不创建代码）

```text
reldock/
├── POLICY.md                      # 公开收录准则与合规负面清单声明
├── eslint.config.mjs              # 单文件软/硬行数上限、函数复杂度与防循环依赖门禁
├── docs/
│   └── DESIGN.md                  # 本终审设计文档（v2.2）
├── registry/
│   ├── apps.yaml                  # 精选跨端开源软件清单（30-50 款起步，一键 Fork 核心修改文件）
│   ├── categories.yaml            # 消费级分类与中英译名
│   ├── denylist.yaml              # CI 自动拦截关键词/Topic 负面清单
│   └── local.private.yaml         # (.gitignore 忽略) 仅本地预览可选私有叠加，永不入库
├── packages/
│   ├── schema/                    # 共享 Zod Schema（输入配置、同步状态、静态 API 契约）
│   ├── matcher/                   # 确定性 Release 资产打分解析器 + 真实脏数据单测套件
│   ├── exporters/                 # 装机单导出器（.ubundle 安全版 / Brewfile / WinGet / Obtainium / OPML）
│   └── pipeline/                  # GitHub 同步、repo_id/owner_id 钉扎、异常冻结、图标 WebP 化与产物生成
├── apps/
│   └── web/                       # Astro 5 真 SSG 双语站（/en, /zh）+ Tailwind + 极轻 Preact Islands
│       ├── public/boot.js         # <1KB 同源外链首绘前初始化脚本（OS/Arch 与简单/专业模式零 FOUC）
│       └── src/components/        # 严控 6 个原子 UI 组件（防视觉膨胀）
└── .github/
    └── workflows/
        ├── sync-and-deploy.yml    # 每日定时同步 + 负面清单预检 + Astro SSG + actions/deploy-pages
        └── pr-check.yml           # 无特权隔离校验（Schema、负面清单、ESLint 行数/依赖门禁、单测）
```

---

## 7. 1 周极简 MVP 交付节奏与后续按需演进

### 7.1 1 周跑通上线（从 0 到自己天天顺手用）
- **Day 1–2（规则与内核）**：初始化 pnpm Monorepo、`POLICY.md` 与 `denylist.yaml` 拦截脚本；录入首批 **30–50 款**常用跨端软件到 `registry/apps.yaml`；完成 `packages/schema` 与 `packages/matcher`（配 50+ 真实 Release 命名单测，准确率 `>= 92%`）。
- **Day 3–4（同步与安全哨兵）**：完成 `packages/pipeline`（GitHub Releases 同步、`repository_id + owner_id` 钉扎、原生 `digest`/Immutable/Attestation 提取、异常发版冻结哨兵），生成全部静态 JSON / `latest-versions.json` / RSS / SVG。
- **Day 5–6（双语工作台与装机单）**：完成 Astro 5 真 SSG 双语站（`/en/` + `/zh/`）、顶部显式 `OS · Arch` 胶囊（`<repo>:` 本地存储隔离）、四合一交付卡（含折叠式 BYO-Mirror 高级模式）、10ms 本地更新雷达、跨端装机单导出（`.ubundle` / `Brewfile` / `WinGet` / `Obtainium JSON` / `OPML` / 短 ID URL Hash 分享）。
- **Day 7（上线与实机闭环）**：跑通 `actions/deploy-pages` 发布至 GitHub Pages；实机验证四端下载链接、`.ubundle` 与 `Obtainium JSON` 导入、PWA `/<repo>/` 作用域以及一键 Fork 自部署文档。

### 7.2 后续按需演进（零压力，全由真实需求驱动）
- **Week 2 轻量增强（自用体验加分）**：接入 Homebrew Cask JSON 与 Scoop JSON，点亮 `Cross-Registry Verified` 跨源哈希互证徽章。
- **若随缘自然起量后（外部用户开始 Fork / 提收录）**：
  - 开启带防注入护栏的 **GitHub Issue Forms + 维护者 Label 门控 IssueOps**；
  - 目录超 300 款时按需启用无工具纯文本沙箱 LLM 做增量更新亮点摘要；
  - 目录超 2,000 款时升级为 GraphQL Alias 批量 + ETag 304 分级同步；
  - 若未来决定独立运营品牌，只需修改 `baseUrl` 一行配置平滑迁移自定义域名。

---

## 8. 清爽大白话 UI/UX 与简单/专业双模式规范

### 8.1 视觉审美总原则（克制清爽、零黑话、非硬仿硬件）
吸收优秀大众消费级 App（如现代白电控制 App）的**清爽秩序感与大白话零门槛体验**，坚决排斥五颜六色的极客彩标墙、霓虹黑底与信息过载；**同时明确不做机械的“机身铭牌 / 固件升级 / 房间切换”等硬件拟物文案**，一切回到清晰自然的日常表达。

- **色彩 Token 严格封顶（4 级灰白 + 1 个克制主色 + 4 态微状态点）**：
  - **画布底色**：`#F5F6F8`（温润浅灰）
  - **卡片表面**：`#FFFFFF` + `1px solid #E5E7EB`（用细柔边框替代脏重阴影，圆角 `16px` 卡片 / `10px` 按钮，高留白）
  - **排版墨色**：主字 `#18181B`，次级文字底线锁定 **`#52525B`**（强守 WCAG AA 对比度，杜绝浅灰字看不清）
  - **唯一主色**：克制低饱和深蓝/深炭灰（如 `#2F5D8A` 或 `#1F2937`），仅用于主操作钮与当前激活的设备分段胶囊
  - **状态圆点（`6–8px`）**：绿 `#16A34A`（已核对）/ 琥珀 `#D97706`（有新版本）/ 灰 `#9CA3AF`（官方发布）/ 红 `#DC2626`（暂停下载），**必须配大白话短文**，不单靠颜色传意
- **首页应用卡硬限 4 要素**：① 归一化圆角图标（`48×48px`）、② 软件名 + 单状态点、③ 单行大白话简介、④ 版本号 + 主下载钮与 `+收藏` 开关。**首页坚决不放 Star 数、开源协议彩标、多平台图标墙。**

### 8.2 「简单模式（默认）/ 专业模式」原地渐进披露设计
为防止双模式导致开发量翻倍或视觉割裂，**严禁编写两套界面**，强制采用 **“同一套组件布局 + 顶栏轻开关 + `data-pro-only` 纯 CSS 原地显隐”**（增本 `< 10%`）：

| 界面区域 | 简单模式（默认 · 普通人一眼上手） | 专业模式（顶栏一键切换 · 原地展开） |
| --- | --- | --- |
| **顶部设备切换** | `Mac（苹果芯片）` / `Mac（Intel）` / `Windows` / `安卓手机` / `Linux`（隐去 `arm64-v8a`/`x86_64` 黑话） | 附加精确架构与包格式标识（`arm64` / `x64` / `AppImage`） |
| **状态与安全提示** | 大白话微状态灯：**“官方原版 · 已核对”** / **“有新版本”** / **“官方发布”** / **“暂停下载（检测到异常）”** | 原地展开 `SHA-256` 原文（截断 + 一键复制）、跨源哈希互证、Immutable/Attestation 溯源详情与 VirusTotal 直达外链 |
| **下载与安装区** | 首屏只放单个清晰主钮 **「下载安装包」** + 一句大白话避坑提示（如 Mac 隐私放行说明） | 原地展开 `brew` / `winget` / `scoop` / `flatpak` 一键复制条、`obtainium://` 深链、全变体备选包与默认关闭的自定义弱网镜像开关 |
| **清单与更新检查** | 叫 **「我的软件」 / 「检查更新」**，直接列出哪些收藏软件出了新版，并支持复制分享链接 | 原地解锁跨端批量导出（**UniGetUI `.ubundle`** / `Brewfile` / `WinGet JSON` / `Obtainium JSON` / `OPML`） |
| **免切全局小入口** | 详情页底部留一行极轻的“查看技术细节（校验码 / 命令行）”，临时需要时单页展开 | — |

### 8.3 前端工程细节与 MVP 视觉防膨胀裁剪
1. **零首屏闪烁（Zero FOUC）且严守 `<meta>` CSP**：严禁开启 `'unsafe-inline'`。在 `<head>` 引入 `< 1KB` 同源外链脚本 `boot.js`（命中 `script-src 'self'`），于首次绘制前同步读取 `<repo>:env` 与 `<repo>:mode` 并挂载 `html[data-os]` 与 `html[data-mode]`，纯 CSS 在 0ms 直接呈现对应平台与模式，零闪烁。
2. **开源图标视觉归一化与防 XSS**：禁止运行时外链外部图标；CI 构建期将图标统一转换为 `96px` 本地静态 WebP（剥离 SVG 潜在脚本），缺图用确定性低饱和首字母 Squircle 占位，前端统一细框底托并定尺寸（`CLS = 0`）。
3. **零外链中英混排与等宽数字**：系统字体栈 + `line-height: 1.6` 缓解中英基线差；版本号、文件体积与哈希强制 `ui-monospace` + `tabular-nums`，长哈希截断配一键复制防撑破移动端。
4. **严格组件封顶（防陷入“调像素黑洞”）**：
   - 不引重型 UI 组件库，全站仅维护 **6 个原子组件**：`DeviceSwitcher`、`AppCard`、`StatusDot`、`CommandBar`、`DetailTable`、`DisclosureRow`。
   - **MVP 首期坚决砍掉 3 项视觉债**：① **只做浅色模式，砍暗色模式**（CSS 变量预留后续按需 1 小时补齐）；② **砍截图轮播与图床**（详情页提供干净外链前往原仓看图）；③ **砍复杂动效与多视图切换**（只保留按键微反馈与“已复制 ✓”即时反馈）。

---

## 9. 代码规模与防巨石工程治理规范（Code Quality & Anti-Monolith）

为避免单人 + AI 协作开发中滚出难以维护的 800–1,200 行“上帝文件”，自项目 Day 1 即在 `eslint.config.mjs` 与 `.github/workflows/pr-check.yml` 落地分层治理规则；同时严防一刀切诱发“机械拆碎文件（`part1.ts`/`part2.ts`）”或“压行写天书”的反模式。

### 9.1 分文件类型的单文件行数软/硬上限
基于 ESLint `max-lines`（配置 `skipBlankLines: true, skipComments: true`，只计有效代码行）：

| 文件类别 | 软上限（本地 `warn`） | 硬上限（CI `error` 阻断） | 设计意图 |
| --- | --- | --- | --- |
| **TypeScript 逻辑模块 / Preact 岛 / CI 脚本**（`packages/**/*.ts`, `apps/web/src/**/*.{ts,tsx}`） | **200 行** | **350 行** | 强制单一职责拆分，刚好落在单人阅读与 AI 精准修改的黄金上下文窗口 |
| **Astro 页面与组件模板**（`apps/web/src/**/*.astro`） | **250 行** | **400 行** | 兼容 Frontmatter + HTML + Tailwind 类名，适当放宽 50 行避免强拆无意义碎组件 |
| **单元测试、YAML 清单、生成 JSON、i18n 字典、CSS Token** | **彻底豁免** | **彻底豁免** | 数据与测试追求可读性与完整性，严禁强拆制造碎片噪音 |

### 9.2 比纯行数更治本的 3 条防巨石结构红线
1. **严格单向分层依赖**：依赖方向死锁为 `packages/schema` → `packages/matcher` & `packages/exporters` → `packages/pipeline` → `apps/web`，CI 启用循环依赖检测（`import/no-cycle`）阻断反向耦合。
2. **函数粒度与圈复杂度封顶**：ESLint 同步启用 `max-lines-per-function`（单函数有效代码 `<= 60` 行，测试与 Astro 模板豁免）与 `complexity`（圈复杂度 `<= 12`），防止出现“200 行文件里塞 1 个 180 行大泥球函数”的钻空子行为。
3. **跨层只认 Schema 静态契约**：同步管道（`packages/pipeline`）与静态网站（`apps/web`）严禁直接共享运行时内部逻辑，仅通过 `packages/schema` 定义的版本化静态 JSON 契约通信，确保任何一层都能独立重构替换。
