# RelDock Inclusion Policy & Compliance Charter / 收录准则与公开仓库合规声明

> **Scope / 适用范围**：This policy governs the public `RelDock` repository, its Git history, automated CI checks (`registry/denylist.yaml`), and all static pages published via GitHub Pages.  
> 本准则适用于 `RelDock` 公开主仓库、Git 提交历史、自动化 CI 拦截规则（`registry/denylist.yaml`）以及通过 GitHub Pages 对外发布的所有静态内容。

---

## English

### 1. Core Principle: 100% Clean Public Repository

RelDock is a zero-backend, forkable open-source software workbench hosted directly on GitHub and GitHub Pages. To protect the public repository, maintainers, and downstream forkers, RelDock enforces **strict upfront exclusion** rather than hiding disallowed entries behind frontend flags:

- Disallowed software **must never be committed** to `registry/apps.yaml`, any other tracked file, or the Git history.
- RelDock **never hosts, mirrors, or re-packages** software binaries. Every download link points directly to the upstream project's official GitHub Releases or official ecosystem package managers (`winget`, `scoop`, `Homebrew`, `Flathub`, `F-Droid`).
- RelDock surfaces verifiable supply-chain facts (such as upstream `SHA-256` digests, immutable releases, and cross-registry hash matches) **without** making subjective safety warranties or claiming that any third-party software is guaranteed malware-free.

### 2. Inclusion Criteria

To be listed in the public `registry/apps.yaml`, an application must satisfy all of the following:

1. **Recognized Open-Source License**: Published under a clear, OSI-approved open-source license (e.g., MIT, Apache-2.0, GPL-2.0/3.0, LGPL-2.1/3.0, AGPL-3.0, MPL-2.0, BSD-2/3-Clause) with complete public source code in the referenced repository.
2. **Active & Maintained**: Repository is public, not archived, not disabled, and actively maintained.
3. **Installable Official Binaries**: Publishes ready-to-install end-user binaries directly on GitHub Releases (e.g., `.apk`, `.dmg`, `.pkg`, `.exe`, `.msi`, `.msix`, `.AppImage`, `.deb`, `.rpm`, or official portable desktop bundles).
4. **Clear Everyday Utility**: Provides genuine, lawful everyday value across one or more target platforms (Android, macOS, Windows, Linux).
5. **Plain-Language Metadata**: Entry includes concise, jargon-free English and Chinese descriptions (`i18n.en` / `i18n.zh`) and verified ecosystem identifiers only when confirmed to exist.

### 3. Explicit Exclusion List (Denylist)

The following categories are **strictly prohibited** from the public repository and automatically blocked in CI by `registry/denylist.yaml`:

1. **Censorship-Circumvention / Proxy & Tunneling Clients**: Proxy clients, VPN circumvention tools, traffic-obfuscation cores, node managers, and subscription converters/parsers.
2. **Cracks, Piracy & License Bypass Tools**: Software cracks, keygens, activation/KMS bypass tools, pirated builds, DRM circumvention utilities, and unauthorized redistribution packages.
3. **Gray-Area Scrapers, Exploit & Malicious Tools**: Unauthorized content/account scrapers, credential stealers, spyware, cheat engines, exploit frameworks, and abuse automation tools.
4. **Closed-Source or Opaque Binaries**: Repositories that only distribute compiled binaries without corresponding open-source code, or use source-available / proprietary licenses that do not meet OSI open-source standards.

### 4. Clear Boundaries (No False Positives on Lawful Tools)

RelDock draws a clear distinction between prohibited proxy/abuse tools and mainstream, lawful open-source productivity and networking utilities. The following categories are **permitted and welcomed**:

- **LAN File Transfer**: e.g., **LocalSend** (local Wi-Fi file sharing).
- **Personal File Synchronization & Backup**: e.g., **Syncthing**, **Syncthing-Fork**, **Kopia**, **Nextcloud Desktop**.
- **Legitimate Remote Desktop & Support**: e.g., **RustDesk** (open-source remote desktop distributed lawfully on major app stores and package registries).
- **Standard Password Managers, 2FA & Local Encryption**: e.g., **KeePassXC**, **KeePassDX**, **Aegis Authenticator**, **Cryptomator**.

### 5. Automated CI Enforcement & Local Private Overlay

- **CI Blocking**: Every Pull Request and scheduled sync runs automated checks against `registry/denylist.yaml` (`blockedKeywords`, `blockedTopics`, `blockedRepos`) across repository names, descriptions, topics, and registry metadata. Any match immediately fails CI.
- **Optional Local-Only Overlay**: `.gitignore` reserves `registry/local.private.yaml` for personal local preview (`pnpm dev`). Private overlays are **strictly excluded from Git** and **never deployed** to public GitHub Pages.

### 6. Disputes, Takedowns & Security Reports

If you are a rights holder, upstream maintainer, or community member and believe a listed entry violates this policy, infringes rights, has been compromised (e.g., repository hijacking / malicious release), or was mistakenly blocked by `denylist.yaml`:

1. **Compliance / Removal / False-Positive Appeal**: Open a GitHub Issue on the repository with the prefix `[Policy]` or `[Takedown]`, citing the app `id`, upstream `owner/repo`, and concrete evidence.
2. **Urgent Security / Compromise Reports**: Report suspicious release tampering, `owner_id` takeovers, or hash mismatches via GitHub **Security Advisories** (private reporting) or an urgent issue tagged `[Security]`.
3. **Handling SLA & Resolution**:
   - Verified policy violations or active supply-chain compromises will be removed or frozen immediately.
   - If a disallowed item is accidentally merged into the public repository, maintainers will remove it promptly and evaluate history cleanup if required.
   - Confirmed false positives in `registry/denylist.yaml` will be refined via PR with regression test coverage.

---

## 中文

### 1. 核心原则：公开仓库 100% 纯净合规

RelDock 是一个运行在 GitHub 与 GitHub Pages 上的零后端、可一键 Fork 的开源软件工作台。为保护公开主仓库、维护者与下游 Fork 用户的长期安全，本项目坚持**“公开仓库 100% 明文禁收”**，**严禁采用“仓库保留但前端默认隐藏”的做法**：

- 任何属于负面清单的软件**严禁进入 `registry/apps.yaml`、任何受版本控制的文件或 Git 提交历史**。
- RelDock **绝不托管、镜像、代理或二次打包**任何软件安装包，所有下载入口均直连上游官方 GitHub Releases 或官方包管理生态（`winget`、`scoop`、`Homebrew`、`Flathub`、`F-Droid`）。
- RelDock 仅客观呈现可复核的供应链事实（如上游原生 `SHA-256` 校验和、不可变发布状态、跨源哈希互证结果），**不对任何第三方软件作出“绝对安全无毒”的主观担保**。

### 2. 公开收录标准

进入公开 `registry/apps.yaml` 的软件必须同时满足以下条件：

1. **明确的 OSI 开源协议与公开源码**：使用清晰的 OSI 认可开源许可证（如 MIT、Apache-2.0、GPL-2.0/3.0、LGPL-2.1/3.0、AGPL-3.0、MPL-2.0、BSD-2/3-Clause 等），且对应仓库公开完整源代码。
2. **活跃维护**：仓库公开、非归档（not archived）、非禁用状态，并保持正常维护。
3. **官方 GitHub Releases 可安装二进制**：最近 Release 直接附带面向终端用户的可安装包（如 `.apk`、`.dmg`、`.pkg`、`.exe`、`.msi`、`.msix`、`.AppImage`、`.deb`、`.rpm` 或官方桌面便携包）。
4. **合规且高频实用**：覆盖 Android、macOS、Windows、Linux 中至少一个平台，面向正常合法的日常办公、创作、学习、开发或效率需求。
5. **大白话元数据**：具备准确、无黑话的中英双语一句话简介（`i18n.en` / `i18n.zh`），且仅填写经核验真实存在的生态包名。

### 3. 明文禁收负面清单（Denylist）

以下类别**严禁收录**，并由 `registry/denylist.yaml` 在 CI 阶段自动阻断：

1. **科学上网 / 翻墙代理与订阅工具**：各类翻墙代理客户端、协议内核、节点管理及订阅转换工具。
2. **破解、盗版与激活绕过工具**：软件破解补丁、注册机（Keygen）、盗版激活/KMS 工具、版权保护绕过及侵权分发包。
3. **灰色爬虫、恶意或敏感滥用工具**：违规抓取/爬号工具、窃密/木马/间谍软件、外挂作弊、漏洞利用框架及其他灰色自动化滥用工具。
4. **无公开源码的闭源包**：仅借用 GitHub Releases 分发编译产物却不公开完整源码的仓库，或非 OSI 开源协议的专有/源可用软件。

### 4. 清晰划界（绝不误伤主流合规软件）

本清单严格区分“翻墙代理/灰色滥用工具”与“全球主流应用商店及开源生态均合法分发的正常效率工具”，以下类别**正常收录**：

- **局域网文件互传**：如 **`LocalSend`**（同局域网跨设备传文件）。
- **个人跨端同步与备份**：如 **`Syncthing`**、**`Syncthing-Fork`**、**`Kopia`**、**`Nextcloud Desktop`**。
- **合规开源远程桌面**：如 **`RustDesk`**（主流商店与包管理器合法分发的开源远程协助软件）。
- **本地密码管理、两步验证与文件加密**：如 **`KeePassXC`**、**`KeePassDX`**、**`Aegis Authenticator`**、**`Cryptomator`**。

### 5. 自动化拦截与本地私有隔离留口

- **CI 强制预检**：每次 PR 检查与定时同步均依据 `registry/denylist.yaml`（`blockedKeywords`、`blockedTopics`、`blockedRepos`）扫描仓库标识、简介、Topic 与清单文本，命中即直接阻断构建。
- **本地私有隔离（可选）**：`.gitignore` 中预留 `registry/local.private.yaml`，仅供个人在本地 `pnpm dev` 预览时按需叠加；该文件**永不提交入 Git、永不部署至公开 GitHub Pages**。

### 6. 争议、下架与安全反馈通道

如您是版权方、上游维护者或社区用户，发现收录条目存在合规争议、侵权风险、账号劫持/投毒发版，或认为正常软件被 `denylist.yaml` 误拦，请按以下通道联系：

1. **合规下架 / 版权争议 / 误拦申诉**：在仓库提交标题带 `[Policy]` 或 `[Takedown]` 前缀的 GitHub Issue，写明软件 `id`、上游 `owner/repo` 及具体依据。
2. **紧急安全与供应链异常通报**：若发现上游仓库转移（`owner_id` 变更）、同 Tag 资产被篡改或哈希冲突，请优先通过 GitHub **Security Advisories** 私密上报，或提交带 `[Security]` 标记的紧急 Issue。
3. **处理原则**：
   - 核实属于禁收类别或存在供应链投毒风险的条目，将第一时间下架或冻结发布。
   - 若因失误合入违禁条目，将立即移除并视情况清理受影响历史。
   - 核实属于 `denylist.yaml` 误伤的合规软件，将通过 PR 修正规则并补充防误伤回归测试。
