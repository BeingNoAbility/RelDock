import type { AppRegistryEntry, RepoLockEntry } from '@reldock/schema';
import { fetchHomebrewCaskIndex, fetchScoopIndex } from './cross-registry-fetch.js';
import { assertRegistryDenylistClean } from './denylist-gate.js';
import { emitAllArtifacts } from './emit-artifacts.js';
import {
  loadPreviousSnapshotApps,
  loadRegistry,
  loadRepoLocks,
} from './registry-loader.js';
import { syncSingleApp } from './sync-app.js';
import type {
  CrossRegistryIndex,
  FetchLike,
  SnapshotStats,
  SyncAppResult,
  SyncPipelineOptions,
  SyncSummary,
} from './types.js';

const DEFAULT_CONCURRENCY = 6;

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length));

  async function runWorker(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (item !== undefined) {
        results[idx] = await worker(item, idx);
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

async function loadCrossRegistryIndexes(
  apps: readonly AppRegistryEntry[],
  skip: boolean,
  fetchImpl?: FetchLike,
): Promise<CrossRegistryIndex> {
  if (skip) {
    return { homebrewCasks: new Map(), scoopManifests: new Map() };
  }
  const scoopSpecs = apps
    .map((app) => app.ecosystems?.scoop)
    .filter((s): s is string => Boolean(s));
  const [homebrewCasks, scoopManifests] = await Promise.all([
    fetchHomebrewCaskIndex(fetchImpl),
    fetchScoopIndex(scoopSpecs, fetchImpl),
  ]);
  return { homebrewCasks, scoopManifests };
}

function accumulateCrossRegistryStats(stats: SnapshotStats, result: SyncAppResult): void {
  for (const check of result.entity.trust.crossRegistry) {
    if (check.status === 'verified') stats.crossRegistryVerified += 1;
    else if (check.status === 'pending') stats.crossRegistryPending += 1;
    else if (check.status === 'mismatch') stats.crossRegistryMismatch += 1;
    else stats.crossRegistryUnavailable += 1;
  }
}

function computeSnapshotStats(results: readonly SyncAppResult[]): SnapshotStats {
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

function collectOutputs(results: readonly SyncAppResult[]): {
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

export async function runSyncPipeline(options: SyncPipelineOptions): Promise<SyncSummary> {
  const syncedAt = (options.now ? options.now() : new Date()).toISOString();
  const { apps, categories, denylist, collections, warnings: registryWarnings } = loadRegistry(
    options.rootDir,
  );
  assertRegistryDenylistClean(apps, denylist);

  const previousLocks = loadRepoLocks(options.rootDir);
  const previousSnapshotApps = loadPreviousSnapshotApps(options.rootDir);
  const crossRegistryIndex = await loadCrossRegistryIndexes(
    apps,
    Boolean(options.skipCrossRegistry),
    options.fetchImpl,
  );

  const results = await mapWithConcurrency(
    apps,
    options.concurrency ?? DEFAULT_CONCURRENCY,
    (entry) =>
      syncSingleApp(entry, {
        rootDir: options.rootDir,
        denylist,
        crossRegistryIndex,
        previousLock: previousLocks?.repos[entry.id],
        previousEntity: previousSnapshotApps.get(entry.id),
        githubOpts: { token: options.githubToken, fetchImpl: options.fetchImpl },
        fetchImpl: options.fetchImpl,
        skipIcons: options.skipIcons,
        skipAttestations: options.skipAttestations,
        skipFlathubVerify: options.skipFlathubVerify,
        syncedAt,
      }),
  );

  const { locks, warnings, unusedOverridesByApp, rawAssetCounts } = collectOutputs(results);
  const { emit, snapshot } = emitAllArtifacts({
    rootDir: options.rootDir,
    siteBaseUrl: options.siteBaseUrl,
    generatedAt: syncedAt,
    categories,
    collections,
    entities: results.map((r) => r.entity),
    locks,
    stats: computeSnapshotStats(results),
  });

  return {
    generatedAt: syncedAt,
    snapshot,
    emit,
    warnings: [...registryWarnings, ...warnings],
    unusedOverridesByApp,
    rawAssetCounts,
  };
}
