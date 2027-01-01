import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  AppEntitySchema,
  CatalogMinSchema,
  LatestVersionsSchema,
  type AppEntity,
  type CatalogMin,
  type CategoryEntry,
  type CollectionEntry,
  type LatestVersions,
  type RepoLockEntry,
} from '@reldock/schema';
import {
  renderAllAtomFeed,
  renderAppAtomFeed,
  renderBadgeSvg,
  resolveSiteBaseUrl,
} from './emit-xml-svg.js';
import {
  writeLastGoodSnapshotIfChanged,
  writeRepoLocksIfChanged,
} from './state-snapshot.js';
import type { EmitSummary, SnapshotFile, SnapshotStats } from './types.js';

export { writeLastGoodSnapshotIfChanged, writeRepoLocksIfChanged };

export interface EmitArtifactsInput {
  rootDir: string;
  siteBaseUrl?: string;
  generatedAt: string;
  categories: readonly CategoryEntry[];
  collections?: readonly CollectionEntry[];
  entities: readonly AppEntity[];
  previousSafeApps?: ReadonlyMap<string, AppEntity>;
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

  writeFileSync(
    join(dirs.feedsDir, 'all.xml'),
    renderAllAtomFeed(entities, siteBaseUrl, generatedAt),
    'utf8',
  );
  pruneStaleFiles(dirs.appsDir, validAppFiles);
  pruneStaleFiles(dirs.badgesDir, validBadgeFiles);
  pruneStaleFiles(dirs.feedsDir, validFeedFiles);
}

function prepareArtifactDirs(rootDir: string): {
  apiDir: string;
  iconsDir: string;
  dataDir: string;
  perAppDirs: { appsDir: string; badgesDir: string; feedsDir: string };
} {
  const apiDir = join(rootDir, 'apps', 'web', 'public', 'api', 'v1');
  const perAppDirs = {
    appsDir: join(apiDir, 'apps'),
    badgesDir: join(apiDir, 'badges'),
    feedsDir: join(apiDir, 'feeds'),
  };
  const iconsDir = join(rootDir, 'apps', 'web', 'public', 'icons');
  const dataDir = join(rootDir, 'data');
  for (const dir of [apiDir, perAppDirs.appsDir, perAppDirs.badgesDir, perAppDirs.feedsDir, iconsDir, dataDir]) {
    mkdirSync(dir, { recursive: true });
  }
  return { apiDir, iconsDir, dataDir, perAppDirs };
}

export function emitAllArtifacts(input: EmitArtifactsInput): {
  emit: EmitSummary;
  snapshot: SnapshotFile;
} {
  const siteBaseUrl = resolveSiteBaseUrl({ siteBaseUrl: input.siteBaseUrl });
  const { apiDir, iconsDir, dataDir, perAppDirs } = prepareArtifactDirs(input.rootDir);

  const validated = input.entities.map((entity) => AppEntitySchema.parse(entity));
  const catalogMin = buildCatalogMin(validated, input.categories, input.generatedAt, input.collections);
  const latestJson = JSON.stringify(buildLatestVersions(validated));

  writeFileSync(join(apiDir, 'catalog.min.json'), JSON.stringify(catalogMin), 'utf8');
  writeFileSync(join(apiDir, 'latest-versions.json'), latestJson, 'utf8');
  writePerAppArtifacts(validated, perAppDirs, siteBaseUrl, input.generatedAt);

  const locksPath = join(dataDir, 'repo-locks.json');
  writeRepoLocksIfChanged(locksPath, input.locks, input.generatedAt);

  const lastGoodSnapshotPath = join(dataDir, 'last-good-snapshot.json');
  writeLastGoodSnapshotIfChanged(
    lastGoodSnapshotPath,
    validated,
    input.previousSafeApps ?? new Map(),
    input.generatedAt,
  );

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
      lastGoodSnapshotPath,
      locksPath,
      appFilesWritten: validated.length,
      latestVersionsBytes: latestBuf.length,
      latestVersionsGzipBytes: gzipSync(latestBuf).length,
    },
  };
}
