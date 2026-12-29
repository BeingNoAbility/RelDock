import type { ExportableApp } from '@reldock/exporters';
import type { AppEntity } from '@reldock/schema';
import { withBase } from './paths';

export interface StackCatalogApp extends ExportableApp {
  id: string;
  name: string;
  repo: string;
  i18n: { zh: string; en: string };
  latestTag: string;
  publishedAt: string;
  releaseUrl: string;
  frozen: boolean;
  iconUrl: string;
  detailUrl: string;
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

function rankQuickAddMatch(app: StackCatalogApp, query: string): number {
  const name = app.name.toLowerCase();
  const id = app.id.toLowerCase();
  if (name === query || id === query) {
    return 0;
  }
  if (name.startsWith(query) || id.startsWith(query)) {
    return 1;
  }
  if (name.includes(query) || id.includes(query)) {
    return 2;
  }
  return 3;
}

export function filterQuickAddApps(
  unsavedApps: readonly StackCatalogApp[],
  rawQuery: string,
  limit = 6,
): StackCatalogApp[] {
  const normalized = rawQuery.trim().toLowerCase();
  if (!normalized) {
    return [];
  }
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const matched = unsavedApps.filter((app) => {
    const haystack = `${app.name} ${app.id} ${app.i18n.zh} ${app.i18n.en}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
  return matched
    .sort(
      (a, b) =>
        rankQuickAddMatch(a, normalized) - rankQuickAddMatch(b, normalized) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}
