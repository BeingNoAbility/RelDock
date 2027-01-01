import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  AppEntitySchema,
  RepoLockStateSchema,
  type AppEntity,
  type RepoLockEntry,
  type RepoLockState,
} from '@reldock/schema';
import { areLockMapsSubstantivelyEqual } from './lock-state.js';
import type { LastGoodSnapshotFile } from './types.js';

function readExistingLocks(locksPath: string): RepoLockState | null {
  if (!existsSync(locksPath)) return null;
  try {
    const parsed = RepoLockStateSchema.safeParse(JSON.parse(readFileSync(locksPath, 'utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Writes `data/repo-locks.json` only when substantive lock state changed,
 * preserving timestamps and avoiding noisy CI commits on unchanged days.
 */
export function writeRepoLocksIfChanged(
  locksPath: string,
  locks: Readonly<Record<string, RepoLockEntry>>,
  generatedAt: string,
): { written: boolean; state: RepoLockState } {
  const existing = readExistingLocks(locksPath);
  if (existing && areLockMapsSubstantivelyEqual(existing.repos, locks)) {
    return { written: false, state: existing };
  }
  const mergedRepos: Record<string, RepoLockEntry> = {};
  for (const id of Object.keys(locks).sort()) {
    const nextEntry = locks[id]!;
    const prevEntry = existing?.repos[id];
    const unchanged =
      prevEntry && areLockMapsSubstantivelyEqual({ [id]: prevEntry }, { [id]: nextEntry });
    mergedRepos[id] = unchanged ? { ...nextEntry, locked_at: prevEntry.locked_at } : nextEntry;
  }
  const state = RepoLockStateSchema.parse({
    schema_version: 1,
    updated_at: generatedAt,
    repos: mergedRepos,
  });
  mkdirSync(dirname(locksPath), { recursive: true });
  writeFileSync(locksPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  return { written: true, state };
}

function stripVolatileEntityTimestamps(entity: AppEntity): unknown {
  return {
    ...entity,
    syncedAt: '',
    trust: {
      ...entity.trust,
      crossRegistry: entity.trust.crossRegistry.map((check) => ({ ...check, checkedAt: '' })),
    },
  };
}

function isEntitySubstantivelyEqual(a: AppEntity, b: AppEntity): boolean {
  return (
    JSON.stringify(stripVolatileEntityTimestamps(a)) ===
    JSON.stringify(stripVolatileEntityTimestamps(b))
  );
}

function areAppListsSubstantivelyEqual(
  prev: readonly AppEntity[],
  next: readonly AppEntity[],
): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (!a || !b || !isEntitySubstantivelyEqual(a, b)) return false;
  }
  return true;
}

export function readExistingLastGoodSnapshot(lastGoodPath: string): LastGoodSnapshotFile | null {
  if (!existsSync(lastGoodPath)) return null;
  try {
    const raw = JSON.parse(readFileSync(lastGoodPath, 'utf8')) as {
      schemaVersion?: unknown;
      updatedAt?: unknown;
      apps?: unknown;
    };
    if (raw.schemaVersion !== 1 || typeof raw.updatedAt !== 'string' || !Array.isArray(raw.apps)) {
      return null;
    }
    const apps: AppEntity[] = [];
    for (const item of raw.apps) {
      const parsed = AppEntitySchema.safeParse(item);
      if (!parsed.success || parsed.data.trust.frozen) return null;
      apps.push(parsed.data);
    }
    return { schemaVersion: 1, updatedAt: raw.updatedAt, apps };
  } catch {
    return null;
  }
}

/**
 * Persists only sorted non-frozen AppEntity baselines in compact JSON,
 * skipping writes when only volatile timestamps (`syncedAt`, `updatedAt`, `checkedAt`) changed.
 */
export function writeLastGoodSnapshotIfChanged(
  lastGoodPath: string,
  entities: readonly AppEntity[],
  previousSafeApps: ReadonlyMap<string, AppEntity>,
  generatedAt: string,
): { written: boolean; snapshot: LastGoodSnapshotFile } {
  const candidateApps: AppEntity[] = [];
  for (const entity of entities) {
    if (!entity.trust.frozen) {
      candidateApps.push(entity);
    } else {
      const prevSafe = previousSafeApps.get(entity.id);
      if (prevSafe && !prevSafe.trust.frozen) candidateApps.push(prevSafe);
    }
  }
  candidateApps.sort((a, b) => a.id.localeCompare(b.id));

  const existing = readExistingLastGoodSnapshot(lastGoodPath);
  if (existing && areAppListsSubstantivelyEqual(existing.apps, candidateApps)) {
    return { written: false, snapshot: existing };
  }

  const existingById = new Map((existing?.apps ?? []).map((app) => [app.id, app]));
  const mergedApps = candidateApps.map((app) => {
    const prev = existingById.get(app.id);
    return prev && isEntitySubstantivelyEqual(prev, app) ? prev : app;
  });

  const snapshot: LastGoodSnapshotFile = {
    schemaVersion: 1,
    updatedAt: generatedAt,
    apps: mergedApps,
  };
  mkdirSync(dirname(lastGoodPath), { recursive: true });
  writeFileSync(lastGoodPath, `${JSON.stringify(snapshot)}\n`, 'utf8');
  return { written: true, snapshot };
}
