import type { AppEntity, PlatformOs } from '@reldock/schema';
import { getMessages, localizeNote, truncateSha256, type Locale } from '../i18n';
import { formatAssetTrustScopeNote } from '../i18n/trust-scope';
import { buildExternalAppLinksForOs, type ExternalAppLink } from './external-links';
import {
  buildAndroidStoreLinks, buildNativeCommands, getVirusTotalUrl,
  type AndroidStoreLinks, type PackageManagerCommand,
} from './native-commands';
import { formatRecentTag } from './recency';
import { toSafeHttpsUrl } from './safe-url';
import { resolveAssetForTarget, targetToOs, type DeviceTarget, type ResolvedTargetAsset } from './targets';
import { resolveAssetTrustScope } from './trust-scope';

const resolvedCache = new Map<string, AppEntity>();
const pendingCache = new Map<string, Promise<AppEntity>>();

function isAppEntityShape(raw: unknown): raw is AppEntity {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return false;
  }
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.name === 'string' &&
    typeof obj.repo === 'string' &&
    typeof obj.release === 'object' &&
    obj.release !== null &&
    typeof obj.trust === 'object' &&
    obj.trust !== null &&
    Array.isArray(obj.assetGroups)
  );
}

export function clearAppDetailCache(): void {
  resolvedCache.clear();
  pendingCache.clear();
}

export function getCachedAppDetail(appId: string): AppEntity | undefined {
  return resolvedCache.get(appId);
}

export function fetchAppDetail(basePath: string, appId: string): Promise<AppEntity> {
  const cached = resolvedCache.get(appId);
  if (cached) {
    return Promise.resolve(cached);
  }
  const existing = pendingCache.get(appId);
  if (existing) {
    return existing;
  }
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const req = fetch(`${normalizedBase}api/v1/apps/${encodeURIComponent(appId)}.json`)
    .then((res) => {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return res.json();
    })
    .then((json: unknown) => {
      if (!isAppEntityShape(json)) {
        throw new Error('Invalid app detail JSON');
      }
      resolvedCache.set(appId, json);
      pendingCache.delete(appId);
      return json;
    })
    .catch((err: unknown) => {
      pendingCache.delete(appId);
      throw err;
    });
  pendingCache.set(appId, req);
  return req;
}

export { toSafeHttpsUrl };

function extractIsoDate(publishedAt: string | null | undefined): string {
  if (typeof publishedAt !== 'string') return '';
  const ms = Date.parse(publishedAt.trim());
  if (!Number.isFinite(ms)) return '';
  const iso = new Date(ms).toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : '';
}

export interface PeekViewModel {
  frozen: boolean;
  statusTone: 'green' | 'gray' | 'red';
  statusLabel: string;
  statusProLabel: string;
  iconUrl: string;
  currentOs: PlatformOs;
  resolved: ResolvedTargetAsset | null;
  installNote: string | null;
  osCommands: PackageManagerCommand[];
  externalLinks: ExternalAppLink[];
  androidStores: AndroidStoreLinks | null;
  sha256: string | null;
  truncatedSha256: string;
  virusTotalUrl: string | null;
  assetTrustScopeNote: string | null;
  recentLabel: string | null;
  recentDateTitle: string | null;
  repoUrl: string | null;
  homepageUrl: string | null;
  releaseUrl: string | null;
  publishedDate: string;
  releaseSummary: string | null;
  alternativesTo: string[];
}

function resolveTrustDisplay(
  app: AppEntity,
  locale: Locale,
): Pick<PeekViewModel, 'statusTone' | 'statusLabel' | 'statusProLabel'> {
  const t = getMessages(locale).trust;
  if (app.trust.frozen) {
    return { statusTone: 'red', statusLabel: t.frozenSimple, statusProLabel: t.frozenSimple };
  }
  if (app.trust.tier === 'A') {
    return { statusTone: 'green', statusLabel: t.verifiedSimple, statusProLabel: t.tierAPro };
  }
  if (app.trust.tier === 'B') {
    return { statusTone: 'green', statusLabel: t.verifiedSimple, statusProLabel: t.tierBPro };
  }
  return { statusTone: 'gray', statusLabel: t.directSimple, statusProLabel: t.tierCPro };
}

type PeekMetaFields = Pick<
  PeekViewModel,
  'repoUrl' | 'homepageUrl' | 'releaseUrl' | 'publishedDate' | 'releaseSummary' | 'alternativesTo'
>;

function resolvePeekMeta(app: AppEntity): PeekMetaFields {
  const repoSlug = app.repo.trim();
  const frozen = app.trust.frozen;
  return {
    repoUrl: repoSlug ? toSafeHttpsUrl(`https://github.com/${repoSlug}`) : null,
    homepageUrl: toSafeHttpsUrl(app.homepage),
    releaseUrl: frozen ? null : toSafeHttpsUrl(app.release.htmlUrl),
    publishedDate: extractIsoDate(app.release.publishedAt),
    releaseSummary: frozen ? null : app.release.summary?.trim() || null,
    alternativesTo: (app.alternativesTo ?? []).map((item) => item.trim()).filter(Boolean),
  };
}

type PeekProFields = Pick<
  PeekViewModel,
  'osCommands' | 'externalLinks' | 'androidStores' | 'sha256' | 'truncatedSha256' | 'virusTotalUrl' | 'assetTrustScopeNote'
>;

function resolvePeekProFields(
  app: AppEntity,
  currentOs: PlatformOs,
  resolved: ResolvedTargetAsset | null,
  locale: Locale,
  normalizedBase: string,
): PeekProFields {
  if (app.trust.frozen) {
    return {
      osCommands: [],
      externalLinks: [],
      androidStores: null,
      sha256: null,
      truncatedSha256: truncateSha256(null),
      virusTotalUrl: null,
      assetTrustScopeNote: null,
    };
  }
  const sha256 = resolved?.asset.sha256 ?? null;
  return {
    osCommands: buildNativeCommands(app).filter((c) => c.os === currentOs),
    externalLinks: buildExternalAppLinksForOs(app, currentOs, locale, normalizedBase),
    androidStores: currentOs === 'android' ? buildAndroidStoreLinks(app) : null,
    sha256,
    truncatedSha256: truncateSha256(sha256),
    virusTotalUrl: getVirusTotalUrl(sha256),
    assetTrustScopeNote: formatAssetTrustScopeNote(resolveAssetTrustScope(app, resolved?.asset), locale),
  };
}

export function resolvePeekModel(
  app: AppEntity,
  target: DeviceTarget,
  locale: Locale,
  basePath: string,
  nowMs?: number,
): PeekViewModel {
  const currentOs = targetToOs(target);
  const resolved = resolveAssetForTarget(app, target);
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const iconRel = (app.iconPath ?? `icons/${app.id}.webp`).replace(/^\/+/, '');
  const recent = formatRecentTag(app.release.publishedAt, locale, nowMs);

  return {
    frozen: app.trust.frozen,
    ...resolveTrustDisplay(app, locale),
    ...resolvePeekMeta(app),
    ...resolvePeekProFields(app, currentOs, resolved, locale, normalizedBase),
    iconUrl: `${normalizedBase}${iconRel}`,
    currentOs,
    resolved,
    installNote: localizeNote(app.notes?.[currentOs], locale),
    recentLabel: recent?.text ?? null,
    recentDateTitle: recent?.dateTitle ?? null,
  };
}
