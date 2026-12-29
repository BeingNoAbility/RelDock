import type { ExportableApp } from '@reldock/exporters';
import type { AppEntity } from '@reldock/schema';
import { withBase } from './paths';

export interface StackCatalogApp extends ExportableApp {
  id: string;
  name: string;
  repo: string;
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
