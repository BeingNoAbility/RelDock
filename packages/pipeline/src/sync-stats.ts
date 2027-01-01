import type { RepoLockEntry } from '@reldock/schema';
import type { SnapshotStats, SyncAppResult } from './types.js';

function accumulateCrossRegistryStats(stats: SnapshotStats, result: SyncAppResult): void {
  for (const check of result.entity.trust.crossRegistry) {
    if (check.status === 'verified') stats.crossRegistryVerified += 1;
    else if (check.status === 'pending') stats.crossRegistryPending += 1;
    else if (check.status === 'mismatch') stats.crossRegistryMismatch += 1;
    else stats.crossRegistryUnavailable += 1;
  }
}

export function computeSnapshotStats(results: readonly SyncAppResult[]): SnapshotStats {
  const iconOrigins = {
    'icon-url': 0,
    flathub: 0,
    fdroid: 0,
    'org-avatar': 0,
    'fallback-monogram': 0,
  };
  const stats: SnapshotStats = {
    total: results.length,
    frozen: 0,
    tierA: 0,
    tierB: 0,
    tierC: 0,
    crossRegistryVerified: 0,
    crossRegistryPending: 0,
    crossRegistryUnavailable: 0,
    crossRegistryMismatch: 0,
    iconsFetched: 0,
    iconsFallback: 0,
    iconOrigins,
    unusedOverrideCount: 0,
  };
  for (const res of results) {
    if (res.entity.trust.frozen) stats.frozen += 1;
    if (res.entity.trust.tier === 'A') stats.tierA += 1;
    else if (res.entity.trust.tier === 'B') stats.tierB += 1;
    else stats.tierC += 1;
    if (res.icon.source === 'fetched') stats.iconsFetched += 1;
    else stats.iconsFallback += 1;
    iconOrigins[res.icon.origin] += 1;
    stats.unusedOverrideCount += res.unusedOverrides.length;
    accumulateCrossRegistryStats(stats, res);
  }
  return stats;
}

export function collectSyncOutputs(results: readonly SyncAppResult[]): {
  locks: Record<string, RepoLockEntry>;
  warnings: string[];
  unusedOverridesByApp: Record<string, string[]>;
  rawAssetCounts: Record<string, number>;
} {
  const locks: Record<string, RepoLockEntry> = {};
  const warnings: string[] = [];
  const unusedOverridesByApp: Record<string, string[]> = {};
  const rawAssetCounts: Record<string, number> = {};
  for (const res of results) {
    locks[res.entity.id] = res.lockEntry;
    warnings.push(...res.warnings);
    if (res.unusedOverrides.length > 0) {
      unusedOverridesByApp[res.entity.id] = res.unusedOverrides;
    }
    rawAssetCounts[res.entity.id] = res.rawAssetCount;
  }
  return { locks, warnings, unusedOverridesByApp, rawAssetCounts };
}
