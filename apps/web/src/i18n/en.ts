import type { Messages } from './types';

export const enMessages: Messages = {
  locale: 'en',
  htmlLang: 'en',
  siteName: 'RelDock',
  siteTagline: 'A clean cross-platform workbench for open-source releases',
  nav: {
    catalog: 'Catalog',
    myApps: 'My Apps',
    simpleMode: 'Simple',
    proMode: 'Pro',
    switchLangLabel: '中文',
    deviceLabel: 'Your device',
    deviceConfirmHint: 'Pre-selected for your device. Switch anytime above.',
    deviceConfirmBtn: 'Got it',
    updatesBadgeTitle: 'Apps with updates available',
  },
  targets: {
    'macos-arm64': { simple: 'Mac (Apple Silicon)', proTag: 'arm64' },
    'macos-x64': { simple: 'Mac (Intel)', proTag: 'x64' },
    'windows-x64': { simple: 'Windows', proTag: 'x64' },
    'windows-arm64': { simple: 'Windows (ARM)', proTag: 'arm64' },
    'android-arm64': { simple: 'Android', proTag: 'arm64-v8a' },
    'linux-x64': { simple: 'Linux', proTag: 'AppImage / x64' },
  },
  osNames: {
    macos: 'Mac',
    windows: 'Windows',
    android: 'Android',
    linux: 'Linux',
  },
  trust: {
    verifiedSimple: 'Official · Verified',
    directSimple: 'Official release',
    frozenSimple: 'Downloads paused',
    updateSimple: 'Update available',
    tierAPro: 'Tier A · Cross-Registry Verified',
    tierBPro: 'Tier B · Provenance Verified',
    tierCPro: 'Tier C · Direct from Source',
    crossVerified: 'Verified match',
    crossPending: 'Upstream syncing',
    crossUnavailable: 'Not covered yet',
    crossMismatch: 'Hash mismatch (frozen)',
  },
  home: {
    title: 'RelDock — Cross-Platform Open-Source App Workbench',
    description:
      'Direct official installers for Mac, Windows, Android, and Linux, plus instant local update checks and setup exports.',
    searchPlaceholder: 'Search apps, tasks, or paste a GitHub repository URL…',
    allCategories: 'All',
    onlyCurrentDevice: 'Current device only',
    onlyRecent: 'Updated (7d)',
    showingCount: (visible, total) => `Showing ${visible} of ${total} apps`,
    emptyTitle: 'No matching apps found',
    emptyHint: 'Try a different keyword or adjust the category and device filters.',
    downloadBtn: 'Download',
    detailsBtn: 'Details',
    pausedBtn: 'Paused',
    unsupportedHint: (osList) => `For ${osList}`,
    saveBtn: '+ Save',
    savedBtn: 'Saved ✓',
    funnelTitle: 'This GitHub project is not listed yet',
    funnelDesc: (repo) => `Request to add ${repo} with a pre-filled GitHub Issue form.`,
    funnelBtn: 'Request on GitHub',
  },
  detail: {
    backToCatalog: 'Back to catalog',
    downloadInstaller: 'Download installer',
    pausedNotice:
      'An anomaly was detected in this release. Direct downloads are paused pending manual review.',
    unsupportedNotice:
      'This app does not offer an installer for the selected device. Switch devices above or check other platforms below.',
    compatFallbackNote: (arch) => {
      const labels: Record<string, string> = {
        universal: 'universal installer',
        x64: 'standard compatible installer',
        arm64: 'ARM installer',
        unknown: 'standard installer',
      };
      return `Provides the ${labels[arch] ?? 'compatible installer'} for this device.`;
    },
    installTipHeading: 'Install tip',
    officialLinksHeading: 'Official source & screenshots',
    viewOnGithub: 'View screenshots & README on GitHub',
    officialWebsite: 'Visit official website',
    releaseNotesLink: 'Open official release page',
    showTechDetails: 'View technical details (checksum / CLI)',
    hideTechDetails: 'Hide technical details',
    pkgManagersHeading: 'Install via native package managers',
    pkgManagersHint: 'Recommended for clean installs and automatic background updates',
    androidSectionHeading: 'Android tracking & open stores',
    obtainiumOpenBtn: 'Track in Obtainium',
    obtainiumFallbackNote: 'No Obtainium installed or browsing on desktop? Use the HTTPS fallback:',
    obtainiumInstallLink: 'Get Obtainium',
    fdroidLink: 'View on F-Droid',
    izzyLink: 'View on IzzyOnDroid',
    allPackagesHeading: 'Other platforms & alternative builds',
    allPlatformsHeading: 'All Platforms',
    allPlatformsSubheading: 'Direct official downloads for every platform this app supports.',
    currentDeviceBadge: 'Current',
    compatTag: 'Compatible',
    releasedPrefix: 'Released',
    licensePrefix: 'License',
    similarToPrefix: 'Similar to: ',
    recommendedTag: 'Recommended',
    techTableHeading: 'Verification & release details',
    fieldSha256: 'Selected installer SHA-256',
    fieldTrust: 'Trust tier',
    fieldCrossRegistry: 'Cross-registry check',
    fieldProvenance: 'Provenance & stores',
    fieldRepoPin: 'Immutable repo pin',
    fieldLicense: 'License',
    fieldVirusTotal: 'Zero-cost scan lookup',
    fieldBadgeAndFeed: 'Badge & Atom feed',
    virusTotalLink: 'Inspect SHA-256 on VirusTotal',
    atomFeedLink: 'Atom release feed',
    svgBadgeLabel: 'SVG badge URL',
    watchGithubHint: 'Tip: click Watch → Custom → Releases on GitHub for free email alerts.',
    noDigestAvailable: 'No native GitHub SHA-256 digest published for this asset yet',
    yesLabel: 'Yes',
    noLabel: 'No',
    osiApproved: 'OSI Approved',
    releaseSummaryHeading: 'Upstream release notes summary (English)',
    copyBtn: 'Copy',
    copiedBtn: 'Copied ✓',
    byoMirrorHeading: 'Custom download mirror (advanced)',
    byoMirrorToggle: 'Enable personal mirror verified command (off by default)',
    byoMirrorWarning:
      'Security notice: RelDock never proxies installers. Only enter a mirror prefix you control or trust, and always verify against the official SHA-256 digest below.',
    byoMirrorPlaceholder: 'e.g. https://mirror.example.com/',
    byoMirrorInvalid: 'Enter a valid https:// prefix without spaces or shell characters.',
    byoMirrorNoDigest:
      'No official SHA-256 digest is available for this installer, so mirror command generation is disabled.',
    byoMirrorDesktopOnly:
      'Terminal mirror commands are only generated for desktop devices (Mac, Windows, Linux). On Android, download the official APK or track via Obtainium.',
    byoMirrorCommandHint: 'This command downloads from your mirror and verifies the official SHA-256:',
    byoMirrorSaveBtn: 'Apply',
    byoMirrorResetBtn: 'Clear',
  },
  stack: {
    title: 'My Apps & Update Radar — RelDock',
    description:
      'Check updates for your saved apps locally in milliseconds, share stacks via safe short-ID links, and export cross-platform bundles.',
    heading: 'My Apps',
    subheading: 'Stored locally in your browser. Checks latest releases instantly with no account.',
    checkingUpdates: 'Checking latest versions…',
    bannerUpdates: (count) =>
      count === 1
        ? '1 of your saved apps has a new version'
        : `${count} of your saved apps have new versions`,
    bannerUpToDate: 'All your saved apps are up to date',
    bannerEmpty: 'No saved apps yet',
    bannerFetchError: 'Could not refresh latest versions right now; showing your local list.',
    emptyBody: 'Click "+ Save" on any app in the catalog to track updates, share lists, or export setups.',
    browseCatalogBtn: 'Browse catalog',
    quickAddLabel: 'Quick add',
    quickAddPlaceholder: 'Search by app name, ID, or description to add…',
    quickAddBtn: '+ Add',
    quickAddNoMatch: 'No matching unsaved apps found',
    quickAddAllSaved: 'All catalog apps are already saved',
    quickAddAdded: (name) => `Added ${name} ✓`,
    quickAddClearLabel: 'Clear search',
    quickAddResultsLabel: 'Matching apps to add',
    quickAddHint: '↑↓ move · Enter add · Esc clear',
    collectionsHeading: 'Starter Packs · Quick setup by scenario',
    collectionsCollapsedTitle: 'Starter Packs · One-click batch import',
    collectionsSubheading:
      'Curated open-source bundles for common setups. Import in one click without overwriting your saved versions.',
    collectionsCountBadge: (count) => (count === 1 ? '1 app' : `${count} apps`),
    collectionsImportBtn: 'Import this pack',
    collectionsAlreadySavedBtn: 'All saved',
    collectionsImportResult: (added, alreadySaved, skippedFrozen) => {
      if (added > 0) {
        const notes: string[] = [];
        if (alreadySaved > 0) notes.push(`${alreadySaved} already saved`);
        if (skippedFrozen > 0) notes.push(`skipped ${skippedFrozen} paused`);
        return notes.length > 0
          ? `Imported ${added} (${notes.join(', ')})`
          : `Imported ${added} ${added === 1 ? 'app' : 'apps'}`;
      }
      if (skippedFrozen > 0 && alreadySaved === 0) {
        return `Nothing imported (skipped ${skippedFrozen} paused)`;
      }
      if (skippedFrozen > 0) {
        return `Remaining apps are already saved (skipped ${skippedFrozen} paused)`;
      }
      return 'All apps in this pack are already saved';
    },
    markUpdatedBtn: 'Mark updated',
    removeBtn: 'Remove',
    upToDateTag: 'Up to date',
    updateAvailableTag: 'Update available',
    viewReleaseLink: 'Open official release',
    installedPrefix: 'Saved',
    latestPrefix: 'Latest',
    shareHeading: 'Share & local backup',
    shareDesc: 'Share links carry only catalog short IDs and a plain-text title—never external URLs.',
    shareTitlePlaceholder: 'Optional list title (e.g. New laptop essentials)',
    copyShareLinkBtn: 'Copy share link',
    shareCopiedBtn: 'Link copied ✓',
    showQrBtn: 'Show QR',
    hideQrBtn: 'Hide QR',
    qrAriaLabel: 'App list share QR code',
    qrHint:
      'Scan with another phone or tablet to open and import this app list directly. Generated locally in your browser—never sent to a server.',
    qrTooLongHint:
      'This share link is too long for a reliable QR code. Please use "Copy share link" or "Export JSON backup" below to sync across devices.',
    sharedBannerTitle: (title, count) =>
      title ? `Shared list "${title}" (${count} apps)` : `Shared list (${count} apps)`,
    sharedImportBtn: 'Import into My Apps',
    sharedDismissBtn: 'Dismiss',
    sharedInvalidError: 'This share link is invalid or references unlisted apps and was safely ignored.',
    backupHeading: 'Local JSON backup',
    exportBackupBtn: 'Export JSON backup',
    importBackupBtn: 'Import JSON backup',
    backupSuccess: (count) => `Imported ${count} saved apps`,
    backupError: 'Invalid backup file. Your existing list was not changed.',
    proExportHeading: 'Cross-platform setup exports (Pro mode)',
    proExportDesc:
      'Generate native configs for your package managers. UniGetUI .ubundle enforces SkipHashCheck=false.',
    downloadFileBtn: 'Download',
    includedSummary: (included, skipped) =>
      skipped > 0
        ? `Includes ${included} apps (${skipped} skipped — unsupported format)`
        : `Includes all ${included} apps`,
    noEligibleApps: 'None of your saved apps support this export format.',
  },
  peek: {
    closeLabel: 'Close details',
    openFullPage: 'Open full page',
    loading: 'Loading app details…',
    loadError: 'Could not load details right now. Open the full page instead.',
    supportedSystemsLabel: 'Supported systems',
    sourceLinksLabel: 'Official links',
    officialWebsite: 'Official website',
    releasePage: 'Official release',
    releaseSummaryToggle: 'Release notes summary',
    fullChangelogLink: 'Read full release notes',
    proSectionHeading: 'Pro details (CLI & verification)',
    trustLabel: 'Trust tier',
    repoLabel: 'Repository',
    unsupportedCta: 'View all platforms',
  },
  footer: {
    note: 'All downloads link directly to official GitHub Releases—never rehosted or modified.',
    allFeed: 'All Releases Atom Feed',
    catalogJson: 'Static Catalog JSON',
    forkHint: 'Zero-cost open source · Fork to run your own personal workbench',
  },
};
