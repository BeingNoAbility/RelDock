import {
  CrossRegistryCheckSchema,
  extractSha256FromDigest,
  type AppRegistryEntry,
  type CrossRegistryCheck,
  type CrossRegistrySource,
  type PlatformOs,
  type RawReleaseAsset,
  type ReleaseAssetMatch,
} from '@reldock/schema';
import type { CrossRegistryIndex, CrossRegistryRecord } from './types.js';
import { versionsMatch } from './version.js';

const CANONICAL_PLATFORM_ORDER: readonly PlatformOs[] = ['macos', 'windows', 'linux', 'android'];

const SOURCE_FALLBACK_PLATFORM: Record<CrossRegistrySource, PlatformOs> = {
  'homebrew-cask': 'macos',
  scoop: 'windows',
  winget: 'windows',
  flathub: 'linux',
  fdroid: 'android',
};

export function deriveVerifiedPlatforms(
  verifiedAssetNames: readonly string[],
  source: CrossRegistrySource,
  matchedAssets?: readonly ReleaseAssetMatch[],
): PlatformOs[] {
  if (verifiedAssetNames.length === 0) return [];
  const osByAssetName = new Map<string, PlatformOs>();
  if (matchedAssets) {
    for (const asset of matchedAssets) {
      osByAssetName.set(asset.name, asset.os);
    }
  }
  const found = new Set<PlatformOs>();
  for (const name of verifiedAssetNames) {
    found.add(osByAssetName.get(name) ?? SOURCE_FALLBACK_PLATFORM[source]);
  }
  return CANONICAL_PLATFORM_ORDER.filter((os) => found.has(os));
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Normalizes a GitHub Release asset download URL for exact cross-registry matching.
 * Strips Scoop `#/rename` fragments and enforces `https://github.com/<owner>/<repo>/releases/download/...`.
 */
export function normalizeGitHubDownloadUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') {
    return null;
  }
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 6 || segments[2] !== 'releases' || segments[3] !== 'download') {
    return null;
  }
  const owner = (segments[0] ?? '').toLowerCase();
  const repo = (segments[1] ?? '').toLowerCase();
  const rest = segments.slice(4).map(safeDecodeSegment).join('/');
  return `https://github.com/${owner}/${repo}/releases/download/${rest}`;
}

export function normalizeExternalSha256(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'no_check' || trimmed === ':no_check') {
    return null;
  }
  const hex = trimmed.toLowerCase().startsWith('sha256:') ? trimmed.slice(7).trim() : trimmed;
  return /^[a-fA-F0-9]{64}$/.test(hex) ? hex.toLowerCase() : null;
}

function buildAssetUrlMap(assets: readonly RawReleaseAsset[]): Map<string, RawReleaseAsset> {
  const map = new Map<string, RawReleaseAsset>();
  for (const asset of assets) {
    const norm = normalizeGitHubDownloadUrl(asset.browserDownloadUrl);
    if (norm) {
      map.set(norm, asset);
    }
  }
  return map;
}

/**
 * Strict anti-false-positive verification (DESIGN.md §4.3):
 * Compares SHA-256 ONLY when ALL 3 preconditions hold:
 * 1. Normalized version matches;
 * 2. Exact GitHub Release Asset download URL matches;
 * 3. Both upstream SHA-256 and GitHub native digest are non-empty and non-`:no_check`.
 */
export function verifyAgainstRecord(
  source: CrossRegistrySource,
  record: CrossRegistryRecord,
  releaseTag: string,
  assets: readonly RawReleaseAsset[],
  checkedAt: string,
  matchedAssets?: readonly ReleaseAssetMatch[],
): CrossRegistryCheck {
  if (!versionsMatch(releaseTag, record.version)) {
    return CrossRegistryCheckSchema.parse({
      source,
      status: 'pending',
      upstreamVersion: record.version,
      upstreamSha256: null,
      checkedAt,
    });
  }

  const assetByUrl = buildAssetUrlMap(assets);
  let verifiedSha: string | null = null;
  const verifiedNameSet = new Set<string>();

  for (const candidate of record.candidates) {
    const normUrl = normalizeGitHubDownloadUrl(candidate.url);
    const asset = normUrl ? assetByUrl.get(normUrl) : undefined;
    if (!asset) continue;
    const upstreamSha = normalizeExternalSha256(candidate.sha256);
    const githubSha = extractSha256FromDigest(asset.digest);
    if (!upstreamSha || !githubSha) continue;
    if (upstreamSha !== githubSha) {
      return CrossRegistryCheckSchema.parse({
        source,
        status: 'mismatch',
        upstreamVersion: record.version,
        upstreamSha256: upstreamSha,
        checkedAt,
      });
    }
    verifiedSha = upstreamSha;
    verifiedNameSet.add(asset.name);
  }

  if (!verifiedSha) {
    return CrossRegistryCheckSchema.parse({
      source,
      status: 'unavailable',
      upstreamVersion: record.version,
      upstreamSha256: null,
      checkedAt,
    });
  }

  const verifiedAssetNames = [...verifiedNameSet].sort();
  const verifiedPlatforms = deriveVerifiedPlatforms(verifiedAssetNames, source, matchedAssets);
  return CrossRegistryCheckSchema.parse({
    source,
    status: 'verified',
    upstreamVersion: record.version,
    upstreamSha256: verifiedSha,
    verifiedAssetNames,
    ...(verifiedPlatforms.length > 0 ? { verifiedPlatforms } : {}),
    checkedAt,
  });
}

export function verifyCrossRegistry(
  entry: AppRegistryEntry,
  releaseTag: string,
  assets: readonly RawReleaseAsset[],
  index: CrossRegistryIndex,
  checkedAt: string,
  matchedAssets?: readonly ReleaseAssetMatch[],
): CrossRegistryCheck[] {
  const checks: CrossRegistryCheck[] = [];

  const caskToken = entry.ecosystems?.homebrewCask?.trim().toLowerCase();
  if (caskToken) {
    const record = index.homebrewCasks.get(caskToken);
    checks.push(
      record
        ? verifyAgainstRecord('homebrew-cask', record, releaseTag, assets, checkedAt, matchedAssets)
        : CrossRegistryCheckSchema.parse({ source: 'homebrew-cask', status: 'unavailable', checkedAt }),
    );
  }

  const scoopSpec = entry.ecosystems?.scoop?.trim().toLowerCase();
  if (scoopSpec) {
    const record = index.scoopManifests.get(scoopSpec);
    checks.push(
      record
        ? verifyAgainstRecord('scoop', record, releaseTag, assets, checkedAt, matchedAssets)
        : CrossRegistryCheckSchema.parse({ source: 'scoop', status: 'unavailable', checkedAt }),
    );
  }

  return checks;
}
