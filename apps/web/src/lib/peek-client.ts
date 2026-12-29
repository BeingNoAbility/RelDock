import type { AppEntity, PlatformOs } from '@reldock/schema';
import { getMessages, localizeNote, truncateSha256, type Locale } from '../i18n';
import {
  buildAndroidStoreLinks,
  buildNativeCommands,
  getVirusTotalUrl,
  type AndroidStoreLinks,
  type PackageManagerCommand,
} from './native-commands';
import { formatRecentTag } from './recency';
import {
  resolveAssetForTarget,
  targetToOs,
  type DeviceTarget,
  type ResolvedTargetAsset,
} from './targets';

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

export interface PeekViewModel {
  statusTone: 'green' | 'gray' | 'red';
  statusLabel: string;
  statusProLabel: string;
  iconUrl: string;
  currentOs: PlatformOs;
  resolved: ResolvedTargetAsset | null;
  installNote: string | null;
  osCommands: PackageManagerCommand[];
  androidStores: AndroidStoreLinks | null;
  sha256: string | null;
  truncatedSha256: string;
  virusTotalUrl: string | null;
  recentLabel: string | null;
  recentDateTitle: string | null;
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
  const sha256 = resolved?.asset.sha256 ?? null;
  const recent = formatRecentTag(app.release.publishedAt, locale, nowMs);

  return {
    ...resolveTrustDisplay(app, locale),
    iconUrl: `${normalizedBase}${iconRel}`,
    currentOs,
    resolved,
    installNote: localizeNote(app.notes?.[currentOs], locale),
    osCommands: buildNativeCommands(app).filter((c) => c.os === currentOs),
    androidStores: currentOs === 'android' ? buildAndroidStoreLinks(app) : null,
    sha256,
    truncatedSha256: truncateSha256(sha256),
    virusTotalUrl: getVirusTotalUrl(sha256),
    recentLabel: recent?.text ?? null,
    recentDateTitle: recent?.dateTitle ?? null,
  };
}
