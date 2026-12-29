English | [简体中文](./POLICY.zh-CN.md)

# RelDock Inclusion Policy & Compliance Charter

> **Scope:** This policy governs the public `RelDock` repository, its Git history, automated CI checks (`registry/denylist.yaml`), and all static pages published via GitHub Pages.

---

## 1. Core Principle: 100% Clean Public Repository

RelDock is a zero-backend, forkable open-source software workbench hosted directly on GitHub and GitHub Pages. To protect the public repository, maintainers, and downstream forkers, RelDock enforces **strict upfront exclusion** rather than hiding disallowed entries behind frontend flags:

- Disallowed software **must never be committed** to `registry/apps.yaml`, any other tracked file, or the Git history.
- RelDock **never hosts, mirrors, or re-packages** software binaries. Every download link points directly to the upstream project's official GitHub Releases or official ecosystem package managers (`winget`, `scoop`, `Homebrew`, `Flathub`, `F-Droid`).
- RelDock surfaces verifiable supply-chain facts (such as upstream `SHA-256` digests, immutable releases, and cross-registry hash matches) **without** making subjective safety warranties or claiming that any third-party software is guaranteed malware-free.

## 2. Inclusion Criteria

To be listed in the public `registry/apps.yaml`, an application must satisfy all of the following:

1. **Recognized Open-Source License**: Published under a clear, OSI-approved open-source license (e.g., MIT, Apache-2.0, GPL-2.0/3.0, LGPL-2.1/3.0, AGPL-3.0, MPL-2.0, BSD-2/3-Clause) with complete public source code in the referenced repository.
2. **Active & Maintained**: Repository is public, not archived, not disabled, and actively maintained.
3. **Installable Official Binaries**: Publishes ready-to-install end-user binaries directly on GitHub Releases (e.g., `.apk`, `.dmg`, `.pkg`, `.exe`, `.msi`, `.msix`, `.AppImage`, `.deb`, `.rpm`, or official portable desktop bundles).
4. **Clear Everyday Utility**: Provides genuine, lawful everyday value across one or more target platforms (Android, macOS, Windows, Linux).
5. **Plain-Language Metadata**: Entry includes concise, jargon-free English and Chinese descriptions (`i18n.en` / `i18n.zh`) and verified ecosystem identifiers only when confirmed to exist.

## 3. Explicit Exclusion List (Denylist)

The following categories are **strictly prohibited** from the public repository and automatically blocked in CI by `registry/denylist.yaml`:

1. **Censorship-Circumvention / Proxy & Tunneling Clients**: Proxy clients, VPN circumvention tools, traffic-obfuscation cores, node managers, and subscription converters/parsers.
2. **Cracks, Piracy & License Bypass Tools**: Software cracks, keygens, activation/KMS bypass tools, pirated builds, DRM circumvention utilities, and unauthorized redistribution packages.
3. **Gray-Area Scrapers, Exploit & Malicious Tools**: Unauthorized content/account scrapers, credential stealers, spyware, cheat engines, exploit frameworks, and abuse automation tools.
4. **Closed-Source or Opaque Binaries**: Repositories that only distribute compiled binaries without corresponding open-source code, or use source-available / proprietary licenses that do not meet OSI open-source standards.

## 4. Clear Boundaries (No False Positives on Lawful Tools)

RelDock draws a clear distinction between prohibited proxy/abuse tools and mainstream, lawful open-source productivity and networking utilities. The following categories are **permitted and welcomed**:

- **LAN File Transfer**: e.g., **LocalSend** (local Wi-Fi file sharing).
- **Personal File Synchronization & Backup**: e.g., **Syncthing**, **Syncthing-Fork**, **Kopia**, **Nextcloud Desktop**.
- **Legitimate Remote Desktop & Support**: e.g., **RustDesk** (open-source remote desktop distributed lawfully on major app stores and package registries).
- **Standard Password Managers, 2FA & Local Encryption**: e.g., **KeePassXC**, **KeePassDX**, **Aegis Authenticator**, **Cryptomator**.

## 5. Automated CI Enforcement & Local Private Overlay

- **CI Blocking**: Every Pull Request and scheduled sync runs automated checks against `registry/denylist.yaml` (`blockedKeywords`, `blockedTopics`, `blockedRepos`) across repository names, descriptions, topics, and registry metadata. Any match immediately fails CI.
- **Optional Local-Only Overlay**: `.gitignore` reserves `registry/local.private.yaml` for personal local preview (`pnpm dev:web`). Private overlays are **strictly excluded from Git** and **never deployed** to public GitHub Pages.

## 6. Disputes, Takedowns & Security Reports

If you are a rights holder, upstream maintainer, or community member and believe a listed entry violates this policy, infringes rights, has been compromised (e.g., repository hijacking / malicious release), or was mistakenly blocked by `denylist.yaml`:

1. **Compliance / Removal / False-Positive Appeal**: Open a GitHub Issue on the repository with the prefix `[Policy]` or `[Takedown]`, citing the app `id`, upstream `owner/repo`, and concrete evidence.
2. **Urgent Security / Compromise Reports**: Report suspicious release tampering, `owner_id` takeovers, or hash mismatches via GitHub **Security Advisories** (private reporting) or an urgent issue tagged `[Security]`.
3. **Handling SLA & Resolution**:
   - Verified policy violations or active supply-chain compromises will be removed or frozen immediately.
   - If a disallowed item is accidentally merged into the public repository, maintainers will remove it promptly and evaluate history cleanup if required.
   - Confirmed false positives in `registry/denylist.yaml` will be refined via PR with regression test coverage.
