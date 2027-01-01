import type {
  AppEntity,
  CrossRegistryCheck,
  CrossRegistrySource,
  PlatformOs,
  ReleaseAssetMatch,
} from '@reldock/schema';

export type AssetTrustScope =
  | { kind: 'asset-verified'; sources: CrossRegistrySource[] }
  | { kind: 'other-asset-verified'; platforms: PlatformOs[] }
  | { kind: 'none' };

const PLATFORM_ORDER: readonly PlatformOs[] = ['macos', 'windows', 'linux', 'android'];

const SOURCE_PLATFORM_FALLBACK: Record<CrossRegistrySource, PlatformOs> = {
  'homebrew-cask': 'macos',
  scoop: 'windows',
  winget: 'windows',
  flathub: 'linux',
  fdroid: 'android',
};

export function resolveCheckPlatforms(check: CrossRegistryCheck): PlatformOs[] {
  if (check.verifiedPlatforms && check.verifiedPlatforms.length > 0) {
    const present = new Set<PlatformOs>(check.verifiedPlatforms);
    return PLATFORM_ORDER.filter((os) => present.has(os));
  }
  return [SOURCE_PLATFORM_FALLBACK[check.source]];
}

function doesCheckMatchAsset(check: CrossRegistryCheck, asset: ReleaseAssetMatch): boolean {
  if (check.verifiedAssetNames !== undefined) {
    return check.verifiedAssetNames.includes(asset.name);
  }
  if (!asset.sha256 || !check.upstreamSha256) {
    return false;
  }
  return asset.sha256.toLowerCase() === check.upstreamSha256.toLowerCase();
}

function collectVerifiedPlatforms(checks: readonly CrossRegistryCheck[]): PlatformOs[] {
  const present = new Set<PlatformOs>();
  for (const check of checks) {
    for (const os of resolveCheckPlatforms(check)) {
      present.add(os);
    }
  }
  return PLATFORM_ORDER.filter((os) => present.has(os));
}

export function resolveAssetTrustScope(
  app: AppEntity,
  asset: ReleaseAssetMatch | null | undefined,
): AssetTrustScope {
  if (!asset || app.trust.frozen) {
    return { kind: 'none' };
  }
  const verifiedChecks = app.trust.crossRegistry.filter((c) => c.status === 'verified');
  if (verifiedChecks.length === 0) {
    return { kind: 'none' };
  }
  const matchedSources: CrossRegistrySource[] = [];
  for (const check of verifiedChecks) {
    if (doesCheckMatchAsset(check, asset) && !matchedSources.includes(check.source)) {
      matchedSources.push(check.source);
    }
  }
  if (matchedSources.length > 0) {
    return { kind: 'asset-verified', sources: matchedSources };
  }
  if (app.trust.tier === 'A') {
    const platforms = collectVerifiedPlatforms(verifiedChecks);
    if (platforms.length > 0) {
      return { kind: 'other-asset-verified', platforms };
    }
  }
  return { kind: 'none' };
}
