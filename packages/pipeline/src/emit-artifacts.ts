import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  AppEntitySchema,
  CatalogMinSchema,
  LatestVersionsSchema,
  RepoLockStateSchema,
  type AppEntity,
  type CatalogMin,
  type CategoryEntry,
  type CollectionEntry,
  type LatestVersions,
  type RepoLockEntry,
  type RepoLockState,
} from '@reldock/schema';
import {
  renderAllAtomFeed,
  renderAppAtomFeed,
  renderBadgeSvg,
  resolveSiteBaseUrl,
} from './emit-xml-svg.js';
import { areLockMapsSubstantivelyEqual } from './lock-state.js';
import type { EmitSummary, SnapshotFile, SnapshotStats } from './types.js';

export interface EmitArtifactsInput {
  rootDir: string;
  siteBaseUrl?: string;
  generatedAt: string;
  categories: readonly CategoryEntry[];
  collections?: readonly CollectionEntry[];
  entities: readonly AppEntity[];
  locks: Readonly<Record<string, RepoLockEntry>>;
  stats: SnapshotStats;
}

export function buildCatalogMin(
  entities: readonly AppEntity[],
  categories: readonly CategoryEntry[],
  generatedAt: string,
  collections?: readonly CollectionEntry[],
): CatalogMin {
  return CatalogMinSchema.parse({
    schemaVersion: 1,
    generatedAt,
    categories: [...categories],
    ...(collections?.length ? { collections: [...collections] } : {}),
    apps: entities.map((e) => ({
      id: e.id,
      name: e.name,
      repo: e.repo,
      categories: e.categories,
      i18n: e.i18n,
      ...(e.alternativesTo?.length ? { alternativesTo: e.alternativesTo } : {}),
      platforms: e.platforms,
      ...(e.iconPath ? { iconPath: e.iconPath } : {}),
      latestTag: e.release.tag,
      publishedAt: e.release.publishedAt,
      trustTier: e.trust.tier,
      frozen: e.trust.frozen,
      ecosystems: e.ecosystems,
    })),
  });
}

export function buildLatestVersions(entities: readonly AppEntity[]): LatestVersions {
  const map: Record<string, { tag: string; publishedAt: string; url: string; frozen?: boolean }> = {};
  for (const entity of entities) {
    map[entity.id] = {
      tag: entity.release.tag,
      publishedAt: entity.release.publishedAt,
      url: entity.release.htmlUrl,
      ...(entity.trust.frozen ? { frozen: true } : {}),
    };
  }
  return LatestVersionsSchema.parse(map);
}

function pruneStaleFiles(dir: string, validNames: ReadonlySet<string>): void {
  for (const file of readdirSync(dir)) {
    if (!validNames.has(file)) rmSync(join(dir, file), { force: true });
  }
}

function writePerAppArtifacts(
  entities: readonly AppEntity[],
  dirs: { appsDir: string; badgesDir: string; feedsDir: string },
  siteBaseUrl: string,
  generatedAt: string,
): void {
  const validAppFiles = new Set<string>();
  const validBadgeFiles = new Set<string>();
  const validFeedFiles = new Set<string>(['all.xml']);

  for (const entity of entities) {
    const appFile = `${entity.id}.json`;
    const badgeFile = `${entity.id}.svg`;
    const feedFile = `${entity.id}.xml`;
    validAppFiles.add(appFile);
    validBadgeFiles.add(badgeFile);
    validFeedFiles.add(feedFile);

    writeFileSync(join(dirs.appsDir, appFile), JSON.stringify(entity, null, 2), 'utf8');
    writeFileSync(join(dirs.badgesDir, badgeFile), renderBadgeSvg(entity), 'utf8');
    writeFileSync(join(dirs.feedsDir, feedFile), renderAppAtomFeed(entity, siteBaseUrl), 'utf8');
  }

  writeFileSync(join(dirs.feedsDir, 'all.xml'), renderAllAtomFeed(entities, siteBaseUrl, generatedAt), 'utf8');
  pruneStaleFiles(dirs.appsDir, validAppFiles);
  pruneStaleFiles(dirs.badgesDir, validBadgeFiles);
  pruneStaleFiles(dirs.feedsDir, validFeedFiles);
}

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
    const unchanged = prevEntry && areLockMapsSubstantivelyEqual({ [id]: prevEntry }, { [id]: nextEntry });
    mergedRepos[id] = unchanged ? { ...nextEntry, locked_at: prevEntry.locked_at } : nextEntry;
  }
  const state = RepoLockStateSchema.parse({ schema_version: 1, updated_at: generatedAt, repos: mergedRepos });
  writeFileSync(locksPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  return { written: true, state };
}

export function emitAllArtifacts(input: EmitArtifactsInput): { emit: EmitSummary; snapshot: SnapshotFile } {
  const siteBaseUrl = resolveSiteBaseUrl({ siteBaseUrl: input.siteBaseUrl });
  const apiDir = join(input.rootDir, 'apps', 'web', 'public', 'api', 'v1');
  const dirs = { appsDir: join(apiDir, 'apps'), badgesDir: join(apiDir, 'badges'), feedsDir: join(apiDir, 'feeds') };
  const iconsDir = join(input.rootDir, 'apps', 'web', 'public', 'icons');
  const dataDir = join(input.rootDir, 'data');

  for (const dir of [apiDir, dirs.appsDir, dirs.badgesDir, dirs.feedsDir, iconsDir, dataDir]) {
    mkdirSync(dir, { recursive: true });
  }

  const validated = input.entities.map((entity) => AppEntitySchema.parse(entity));
  const catalogMin = buildCatalogMin(validated, input.categories, input.generatedAt, input.collections);
  const latestJson = JSON.stringify(buildLatestVersions(validated));

  writeFileSync(join(apiDir, 'catalog.min.json'), JSON.stringify(catalogMin), 'utf8');
  writeFileSync(join(apiDir, 'latest-versions.json'), latestJson, 'utf8');
  writePerAppArtifacts(validated, dirs, siteBaseUrl, input.generatedAt);

  const locksPath = join(dataDir, 'repo-locks.json');
  writeRepoLocksIfChanged(locksPath, input.locks, input.generatedAt);

  const snapshot: SnapshotFile = {
    schemaVersion: 1,
    generatedAt: input.generatedAt,
    categories: [...input.categories],
    ...(input.collections?.length ? { collections: [...input.collections] } : {}),
    apps: validated,
    stats: input.stats,
  };
  const snapshotPath = join(dataDir, 'snapshot.json');
  writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

  const latestBuf = Buffer.from(latestJson, 'utf8');
  return {
    snapshot,
    emit: {
      apiDir,
      iconsDir,
      snapshotPath,
      locksPath,
      appFilesWritten: validated.length,
      latestVersionsBytes: latestBuf.length,
      latestVersionsGzipBytes: gzipSync(latestBuf).length,
    },
  };
}
