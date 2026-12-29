import {
  ObtainiumExportSchema,
  type ObtainiumAppEntry,
  type ObtainiumExport,
} from '@reldock/schema';
import {
  SAFE_ANDROID_PKG,
  SAFE_REPO_SLUG,
  assertSafeId,
  sanitizePlainLine,
} from './sanitize.js';
import type { ExportableApp } from './types.js';

export interface ObtainiumDeepLinkResult {
  deepLink: string;
  httpsFallbackUrl: string;
  fdroidUrl: string | null;
  obtainiumInstallUrl: string;
  entry: ObtainiumAppEntry;
}

export interface ObtainiumBatchExportResult {
  data: ObtainiumExport;
  json: string;
  includedIds: string[];
  skippedIds: string[];
}

const OBTAINIUM_RELEASES_URL = 'https://github.com/ImranR98/Obtainium/releases/latest';

const ANDROID_OVERRIDE_KEYS = ['android', 'android-arm64', 'android-universal'] as const;

function hasAndroidOverride(app: ExportableApp): boolean {
  const overrides = app.assetOverrides;
  if (!overrides) {
    return false;
  }
  return ANDROID_OVERRIDE_KEYS.some((key) => Boolean(overrides[key]));
}

function isAndroidCapable(app: ExportableApp): boolean {
  const hasEco = Boolean(app.ecosystems?.fdroid ?? app.ecosystems?.izzyOnDroid);
  const hasPlatform = app.platforms?.includes('android') ?? false;
  const hasAsset = app.assets?.some((a) => a.os === 'android') ?? false;
  return hasPlatform || hasEco || hasAsset || hasAndroidOverride(app);
}

function deriveApkFilterRegex(app: ExportableApp): string {
  const ov = app.assetOverrides;
  if (ov?.['android-arm64']) {
    return ov['android-arm64'];
  }
  if (ov?.android) {
    return ov.android;
  }
  if (ov?.['android-universal']) {
    return ov['android-universal'];
  }
  const androidAssets = (app.assets ?? []).filter((a) => a.os === 'android' && a.format === 'apk');
  if (androidAssets.length <= 1) {
    return '';
  }
  const hasArm64 = androidAssets.some((a) => a.arch === 'arm64');
  if (hasArm64) {
    return '(arm64|aarch64).*\\.apk$';
  }
  const hasFoss = androidAssets.some((a) => a.variant === 'foss');
  return hasFoss ? '(foss|fdroid|libre).*\\.apk$' : '';
}

export function buildObtainiumAppEntry(app: ExportableApp): ObtainiumAppEntry {
  const safeRepo = assertSafeId(app.repo, SAFE_REPO_SLUG, 'repo');
  const [owner = 'unknown'] = safeRepo.split('/');
  const fdroidId = app.ecosystems?.fdroid
    ? assertSafeId(app.ecosystems.fdroid, SAFE_ANDROID_PKG, 'fdroid')
    : null;
  const apkFilterRegEx = deriveApkFilterRegex(app);

  const additionalSettings = JSON.stringify({
    includePrereleases: false,
    fallbackToOlderReleases: true,
    filterReleaseTitlesByRegEx: '',
    filterReleaseNotesByRegEx: '',
    verifyLatestTag: false,
    sortMethodChoice: 'date',
    useLatestAssetDateAsReleaseDate: false,
    ...(apkFilterRegEx ? { apkFilterRegEx } : {}),
  });

  return {
    id: fdroidId ?? app.id,
    url: `https://github.com/${safeRepo}`,
    author: owner,
    name: sanitizePlainLine(app.name, 100),
    additionalSettings,
  };
}

export function buildObtainiumDeepLink(
  app: ExportableApp,
  customFallbackUrl?: string,
): ObtainiumDeepLinkResult {
  const entry = buildObtainiumAppEntry(app);
  const encoded = encodeURIComponent(JSON.stringify(entry));
  const fdroidPkg = app.ecosystems?.fdroid
    ? assertSafeId(app.ecosystems.fdroid, SAFE_ANDROID_PKG, 'fdroid')
    : null;

  return {
    deepLink: `obtainium://app/${encoded}`,
    httpsFallbackUrl: customFallbackUrl ?? `${entry.url}/releases/latest`,
    fdroidUrl: fdroidPkg ? `https://f-droid.org/packages/${fdroidPkg}/` : null,
    obtainiumInstallUrl: OBTAINIUM_RELEASES_URL,
    entry,
  };
}

export function exportObtainiumBatch(
  apps: readonly ExportableApp[],
  options: { includeAll?: boolean } = {},
): ObtainiumBatchExportResult {
  const entries: ObtainiumAppEntry[] = [];
  const includedIds: string[] = [];
  const skippedIds: string[] = [];
  const seen = new Set<string>();

  for (const app of apps) {
    if (seen.has(app.id)) {
      continue;
    }
    seen.add(app.id);
    if (!options.includeAll && !isAndroidCapable(app)) {
      skippedIds.push(app.id);
      continue;
    }
    entries.push(buildObtainiumAppEntry(app));
    includedIds.push(app.id);
  }

  const data = ObtainiumExportSchema.parse({ apps: entries });
  return {
    data,
    json: `${JSON.stringify(data, null, 2)}\n`,
    includedIds,
    skippedIds,
  };
}
