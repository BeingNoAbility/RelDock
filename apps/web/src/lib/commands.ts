import { buildObtainiumDeepLink, type ObtainiumDeepLinkResult } from '@reldock/exporters';
import type { AppEntity } from '@reldock/schema';
import {
  buildAndroidStoreLinks,
  buildNativeCommands,
  getVirusTotalUrl,
  type PackageManagerCommand,
} from './native-commands';

export { buildNativeCommands, getVirusTotalUrl, type PackageManagerCommand };

export interface AndroidTrackingInfo {
  obtainium: ObtainiumDeepLinkResult;
  fdroidUrl: string | null;
  izzyUrl: string | null;
}

export function buildAndroidTracking(app: AppEntity): AndroidTrackingInfo | null {
  const isAndroid =
    app.platforms.includes('android') ||
    Boolean(app.ecosystems.fdroid || app.ecosystems.izzyOnDroid);
  if (!isAndroid) {
    return null;
  }
  const obtainium = buildObtainiumDeepLink(app, app.release.htmlUrl);
  const stores = buildAndroidStoreLinks(app);
  return {
    obtainium,
    fdroidUrl: obtainium.fdroidUrl ?? stores?.fdroidUrl ?? null,
    izzyUrl: stores?.izzyUrl ?? null,
  };
}
