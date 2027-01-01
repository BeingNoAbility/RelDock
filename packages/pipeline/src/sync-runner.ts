import type { AppEntity, AppRegistryEntry, Denylist, RepoLockEntry } from '@reldock/schema';
import { fetchHomebrewCaskIndex, fetchScoopIndex } from './cross-registry-fetch.js';
import { assertRegistryDenylistClean } from './denylist-gate.js';
import { emitAllArtifacts } from './emit-artifacts.js';
import {
  loadPreviousSnapshotApps,
  loadRegistry,
  loadRepoLocks,
} from './registry-loader.js';
import { syncSingleApp } from './sync-app.js';
import {
  buildStaleFallbackResult,
  isFatalSyncError,
  resolveCircuitBreakerLimit,
} from './sync-resilience.js';
import { collectSyncOutputs, computeSnapshotStats } from './sync-stats.js';
import type {
  CrossRegistryIndex,
  FetchLike,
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
  let aborted = false;
  const limit = Math.max(1, Math.min(concurrency, items.length));

  async function runWorker(): Promise<void> {
    while (!aborted && cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (item !== undefined) {
        try {
          results[idx] = await worker(item, idx);
        } catch (err) {
          aborted = true;
          throw err;
        }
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
  if (skip) return { homebrewCasks: new Map(), scoopManifests: new Map() };
  const scoopSpecs = apps
    .map((app) => app.ecosystems?.scoop)
    .filter((s): s is string => Boolean(s));
  const [homebrewCasks, scoopManifests] = await Promise.all([
    fetchHomebrewCaskIndex(fetchImpl),
    fetchScoopIndex(scoopSpecs, fetchImpl),
  ]);
  return { homebrewCasks, scoopManifests };
}

interface IsolatedSyncContext {
  options: SyncPipelineOptions;
  denylist: Denylist;
  crossRegistryIndex: CrossRegistryIndex;
  previousLocks: Readonly<Record<string, RepoLockEntry>> | undefined;
  previousSnapshotApps: ReadonlyMap<string, AppEntity>;
  syncedAt: string;
  totalApps: number;
  breakerLimit: number;
  failedIds: string[];
}

async function syncAppWithIsolation(
  entry: AppRegistryEntry,
  ctx: IsolatedSyncContext,
): Promise<SyncAppResult> {
  const previousLock = ctx.previousLocks?.[entry.id];
  const previousEntity = ctx.previousSnapshotApps.get(entry.id);
  try {
    return await syncSingleApp(entry, {
      rootDir: ctx.options.rootDir,
      denylist: ctx.denylist,
      crossRegistryIndex: ctx.crossRegistryIndex,
      previousLock,
      previousEntity,
      githubOpts: {
        token: ctx.options.githubToken,
        fetchImpl: ctx.options.fetchImpl,
        maxRetries: ctx.options.githubMaxRetries,
        retryDelayMs: ctx.options.githubRetryDelayMs,
      },
      fetchImpl: ctx.options.fetchImpl,
      skipIcons: ctx.options.skipIcons,
      skipAttestations: ctx.options.skipAttestations,
      skipFlathubVerify: ctx.options.skipFlathubVerify,
      syncedAt: ctx.syncedAt,
    });
  } catch (err) {
    if (isFatalSyncError(err) || !previousEntity || previousEntity.trust.frozen || !previousLock) {
      throw err;
    }
    ctx.failedIds.push(entry.id);
    if (ctx.failedIds.length > ctx.breakerLimit) {
      throw new Error(
        `Sync circuit breaker tripped: ${ctx.failedIds.length}/${ctx.totalApps} apps failed (limit ${ctx.breakerLimit}): ${ctx.failedIds.join(', ')}`,
      );
    }
    return buildStaleFallbackResult({
      entry,
      previousEntity,
      previousLock,
      rootDir: ctx.options.rootDir,
      syncedAt: ctx.syncedAt,
      error: err,
    });
  }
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

  const isolatedCtx: IsolatedSyncContext = {
    options,
    denylist,
    crossRegistryIndex,
    previousLocks: previousLocks?.repos,
    previousSnapshotApps,
    syncedAt,
    totalApps: apps.length,
    breakerLimit: resolveCircuitBreakerLimit(apps.length, options.maxFailedApps),
    failedIds: [],
  };

  const results = await mapWithConcurrency(
    apps,
    options.concurrency ?? DEFAULT_CONCURRENCY,
    (entry) => syncAppWithIsolation(entry, isolatedCtx),
  );

  const { locks, warnings, unusedOverridesByApp, rawAssetCounts } = collectSyncOutputs(results);
  const { emit, snapshot } = emitAllArtifacts({
    rootDir: options.rootDir,
    siteBaseUrl: options.siteBaseUrl,
    generatedAt: syncedAt,
    categories,
    collections,
    entities: results.map((r) => r.entity),
    previousSafeApps: previousSnapshotApps,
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
