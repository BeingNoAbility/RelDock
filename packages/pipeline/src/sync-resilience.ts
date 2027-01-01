import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  RepoLockEntrySchema,
  type AppEntity,
  type AppRegistryEntry,
  type RepoLockEntry,
} from '@reldock/schema';
import { DenylistBlockedError } from './denylist-gate.js';
import { buildFrozenEntity, buildStaleFallbackEntity } from './entity-builder.js';
import { GitHubRateLimitError } from './github-client.js';
import { syncResolvedAppIcon } from './icon-sources.js';
import type { IconResult, SyncAppResult } from './types.js';

export const STALE_FAILURE_ESCALATION_THRESHOLD = 7;

/**
 * Returns the maximum number of per-app failures tolerated before tripping
 * the global circuit breaker (`failedCount > limit`).
 * Default: 1 app->0, 3->1, 10->2, 20->3, 59+->4 (trips at >=5 or >15%).
 */
export function resolveCircuitBreakerLimit(totalApps: number, maxFailedApps?: number): number {
  if (maxFailedApps !== undefined) {
    return Math.max(0, maxFailedApps);
  }
  return totalApps <= 1 ? 0 : Math.min(4, Math.ceil(totalApps * 0.15));
}

export function isFatalSyncError(err: unknown): boolean {
  return err instanceof DenylistBlockedError || err instanceof GitHubRateLimitError;
}

export async function ensureFallbackIconOnDisk(
  entry: AppRegistryEntry,
  rootDir: string,
): Promise<IconResult> {
  const iconsDir = join(rootDir, 'apps', 'web', 'public', 'icons');
  const filePath = join(iconsDir, `${entry.id}.webp`);
  if (existsSync(filePath)) {
    const size = statSync(filePath).size;
    if (size > 0) {
      return {
        iconPath: `icons/${entry.id}.webp`,
        filePath,
        source: 'fallback',
        origin: 'fallback-monogram',
        bytes: size,
      };
    }
  }
  return syncResolvedAppIcon(
    { entry, repoMeta: { ownerType: 'User', ownerAvatarUrl: '' } },
    iconsDir,
    { skipFetch: true },
  );
}

export async function buildStaleFallbackResult(params: {
  entry: AppRegistryEntry;
  previousEntity: AppEntity;
  previousLock: RepoLockEntry;
  rootDir: string;
  syncedAt: string;
  error: unknown;
}): Promise<SyncAppResult> {
  const { entry, previousEntity, previousLock, rootDir, syncedAt, error } = params;
  const icon = await ensureFallbackIconOnDisk(entry, rootDir);
  const entity = previousLock.frozen
    ? buildFrozenEntity(
        previousEntity,
        entry,
        {
          ...previousEntity.trust,
          tier: 'C',
          label: 'direct-from-source',
          frozen: true,
          freezeReasons: [...previousLock.freeze_reasons],
        },
        syncedAt,
        icon.iconPath,
      )
    : buildStaleFallbackEntity(previousEntity, entry, syncedAt, icon.iconPath);
  const nextFailures = (previousLock.consecutive_failures ?? 0) + 1;
  const lockEntry = RepoLockEntrySchema.parse({
    ...previousLock,
    consecutive_failures: nextFailures,
  });
  const reason = error instanceof Error ? error.message : String(error);
  const warnings = [
    `${entry.id}: stale fallback (keeping ${previousEntity.release.tag}; consecutive_failures=${nextFailures}): ${reason}`,
  ];
  if (nextFailures >= STALE_FAILURE_ESCALATION_THRESHOLD) {
    warnings.push(
      `${entry.id}: ESCALATED stale warning (${nextFailures} consecutive failures) — upstream repo ${entry.repo} may be deleted or archived`,
    );
  }
  return {
    entity,
    lockEntry,
    icon,
    unusedOverrides: [],
    warnings,
    rawAssetCount: previousEntity.assets.length,
  };
}
