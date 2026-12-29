import {
  AppEntitySchema,
  type AppEntity,
  type AppRegistryEntry,
  type PlatformOs,
  type ReleaseAssetMatch,
} from '@reldock/schema';
import { sanitizeReleaseSummary } from './github-client.js';
import { resolveLicenseInfo } from './license.js';
import type { GitHubReleaseData, GitHubRepoMetadata, IconResult } from './types.js';

const PLATFORM_ORDER: readonly PlatformOs[] = ['macos', 'windows', 'linux', 'android'];

export function derivePlatforms(assets: readonly ReleaseAssetMatch[]): PlatformOs[] {
  const present = new Set<PlatformOs>();
  for (const asset of assets) {
    present.add(asset.os);
  }
  return PLATFORM_ORDER.filter((os) => present.has(os));
}

export function findPrimaryDigest(assets: readonly ReleaseAssetMatch[]): string | null {
  const rec = assets.find((a) => a.recommended && a.digest);
  return rec?.digest ?? assets.find((a) => a.digest)?.digest ?? null;
}

export function buildFrozenEntity(
  previous: AppEntity,
  entry: AppRegistryEntry,
  trust: AppEntity['trust'],
  syncedAt: string,
): AppEntity {
  const alternativesTo = entry.alternativesTo ?? previous.alternativesTo;
  return AppEntitySchema.parse({
    ...previous,
    name: entry.name,
    categories: entry.categories,
    i18n: entry.i18n,
    ...(alternativesTo?.length ? { alternativesTo } : {}),
    ecosystems: entry.ecosystems ?? previous.ecosystems,
    notes: entry.notes ?? previous.notes,
    trust,
    syncedAt,
  });
}

export function buildFreshEntity(params: {
  entry: AppRegistryEntry;
  repoMeta: GitHubRepoMetadata;
  release: GitHubReleaseData;
  matched: ReleaseAssetMatch[];
  groups: AppEntity['assetGroups'];
  trust: AppEntity['trust'];
  icon: IconResult;
  syncedAt: string;
}): AppEntity {
  const { entry, repoMeta, release, matched, groups, trust, icon, syncedAt } = params;
  const homepage = entry.homepage ?? repoMeta.homepage ?? undefined;
  const summary = sanitizeReleaseSummary(release.body);
  return AppEntitySchema.parse({
    schemaVersion: 1,
    id: entry.id,
    repo: repoMeta.fullName,
    repoDatabaseId: repoMeta.id,
    ownerId: repoMeta.ownerId,
    name: entry.name,
    categories: entry.categories,
    i18n: entry.i18n,
    ...(entry.alternativesTo?.length ? { alternativesTo: entry.alternativesTo } : {}),
    ...(homepage ? { homepage } : {}),
    license: resolveLicenseInfo(entry, repoMeta.licenseSpdxId),
    iconPath: icon.iconPath,
    platforms: derivePlatforms(matched),
    ecosystems: entry.ecosystems ?? {},
    notes: entry.notes ?? {},
    release: {
      tag: release.tag,
      ...(release.name ? { name: release.name } : {}),
      publishedAt: release.publishedAt,
      htmlUrl: release.htmlUrl,
      prerelease: release.prerelease,
      ...(summary ? { summary } : {}),
    },
    assets: matched,
    assetGroups: groups,
    trust,
    syncedAt,
  });
}
