import type { ExportableApp } from '@reldock/exporters';
import type { AppEntity, LatestVersions } from '@reldock/schema';
import { matchApp } from './fuzzy-search';
import { withBase } from './paths';
import type { InstalledAppsMap } from './storage';

export interface StackCatalogApp extends ExportableApp {
  id: string;
  name: string;
  repo: string;
  i18n: { zh: string; en: string };
  alternativesTo?: string[];
  latestTag: string;
  publishedAt: string;
  releaseUrl: string;
  frozen: boolean;
  iconUrl: string;
  detailUrl: string;
}

export interface CollectionImportOutcome {
  addedCount: number;
  alreadySavedCount: number;
  skippedFrozenCount: number;
}

export interface MergeCollectionResult extends CollectionImportOutcome {
  nextInstalled: InstalledAppsMap;
}

export function buildStackCatalog(
  apps: readonly AppEntity[],
  locale: 'zh' | 'en',
): StackCatalogApp[] {
  return apps.map((app) => ({
    id: app.id,
    name: app.name,
    repo: app.repo,
    i18n: app.i18n,
    ...(app.alternativesTo?.length ? { alternativesTo: app.alternativesTo } : {}),
    latestTag: app.release.tag,
    publishedAt: app.release.publishedAt,
    releaseUrl: app.release.htmlUrl,
    frozen: app.trust.frozen,
    iconUrl: withBase(app.iconPath ?? `icons/${app.id}.webp`),
    detailUrl: withBase(`${locale}/app/${app.id}/`),
    platforms: app.platforms,
    ecosystems: app.ecosystems,
    release: { tag: app.release.tag, htmlUrl: app.release.htmlUrl },
    assets: app.assets.filter((a) => a.os === 'android'),
  }));
}

export interface QuickAddMatch {
  app: StackCatalogApp;
  score: number;
  matchedAlternative: string | null;
}

export function matchQuickAddApps(
  unsavedApps: readonly StackCatalogApp[],
  rawQuery: string,
  limit = 6,
): QuickAddMatch[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return [];
  }
  const matches: QuickAddMatch[] = [];
  for (const app of unsavedApps) {
    const result = matchApp(
      {
        name: app.name,
        id: app.id,
        repo: app.repo,
        desc: `${app.i18n.zh} ${app.i18n.en}`,
        alternativesTo: app.alternativesTo ?? [],
      },
      trimmed,
    );
    if (result.matched) {
      matches.push({ app, score: result.score, matchedAlternative: result.matchedAlternative });
    }
  }
  return matches
    .sort((a, b) => b.score - a.score || a.app.name.localeCompare(b.app.name))
    .slice(0, limit);
}

export function filterQuickAddApps(
  unsavedApps: readonly StackCatalogApp[],
  rawQuery: string,
  limit = 6,
): StackCatalogApp[] {
  return matchQuickAddApps(unsavedApps, rawQuery, limit).map((item) => item.app);
}

function resolveLiveAppState(
  app: StackCatalogApp,
  latest: LatestVersions | null,
): { frozen: boolean; tag: string } {
  const live = latest?.[app.id];
  return {
    frozen: live?.frozen ?? app.frozen,
    tag: live?.tag ?? app.latestTag,
  };
}

export function mergeCollectionApps(
  appIds: readonly string[],
  installed: InstalledAppsMap,
  catalogById: ReadonlyMap<string, StackCatalogApp>,
  latest: LatestVersions | null,
  nowIso: string = new Date().toISOString(),
): MergeCollectionResult {
  const nextInstalled: InstalledAppsMap = { ...installed };
  let addedCount = 0;
  let alreadySavedCount = 0;
  let skippedFrozenCount = 0;

  for (const id of new Set(appIds)) {
    const app = catalogById.get(id);
    if (!app) continue;
    if (nextInstalled[id]) {
      alreadySavedCount += 1;
      continue;
    }
    const { frozen, tag } = resolveLiveAppState(app, latest);
    if (frozen) {
      skippedFrozenCount += 1;
      continue;
    }
    nextInstalled[id] = { tag, savedAt: nowIso };
    addedCount += 1;
  }

  return { nextInstalled, addedCount, alreadySavedCount, skippedFrozenCount };
}
