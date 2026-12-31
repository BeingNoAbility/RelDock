import type { AppEntity, PlatformOs } from '@reldock/schema';
import type { Locale } from '../i18n/types';

export type ExternalToolId = 'unigetui' | 'komi-store' | 'obtainium' | 'flathub';

export interface ExternalAppLink {
  id: ExternalToolId;
  toolName: string;
  os: PlatformOs;
  uri: string;
  guideHref: string;
  guideExternal: boolean;
}

export interface ExternalAppLinkGroup {
  os: PlatformOs;
  links: ExternalAppLink[];
}

export interface BuildExternalLinksOptions {
  buildObtainiumUri?: (app: AppEntity) => string | null;
}

const MAX_VALUE_LENGTH = 256;
const MAX_URI_LENGTH = 2048;
const REPO_SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const FLATHUB_ID_RE = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/;
const ANDROID_PKG_RE = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/;
const OBTAINIUM_PREFIX = 'obtainium://app/';
const KOMI_PLATFORMS: readonly PlatformOs[] = ['android', 'windows', 'linux'];
const OS_ORDER: readonly PlatformOs[] = ['windows', 'android', 'linux', 'macos'];

const OBTAINIUM_BASE_SETTINGS = {
  includePrereleases: false,
  fallbackToOlderReleases: true,
  filterReleaseTitlesByRegEx: '',
  filterReleaseNotesByRegEx: '',
  verifyLatestTag: false,
  sortMethodChoice: 'date',
  useLatestAssetDateAsReleaseDate: false,
} as const;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function normalizeBase(basePath: string): string {
  const inner = basePath.trim().replace(/^\/+|\/+$/g, '');
  return inner ? `/${inner}/` : '/';
}

function hasExplicitInput(raw: string | null | undefined): raw is string {
  return typeof raw === 'string' && (hasControlChar(raw) || raw.trim().length > 0);
}

function sanitizeValue(raw: string | null | undefined, allowWhitespace: boolean): string | null {
  if (typeof raw !== 'string' || hasControlChar(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_VALUE_LENGTH) return null;
  if (!allowWhitespace && /\s/.test(trimmed)) return null;
  return trimmed;
}

function isWithinUriLimit(uri: string): boolean {
  return uri.length > 0 && uri.length <= MAX_URI_LENGTH && !hasControlChar(uri);
}

function parseSafeRepo(rawRepo: string | null | undefined): { owner: string; repo: string } | null {
  const slug = sanitizeValue(rawRepo, false);
  if (!slug || !REPO_SLUG_RE.test(slug) || slug.includes('..')) return null;
  const [owner, repo] = slug.split('/');
  if (!owner || !repo || owner === '.' || repo === '.') return null;
  return { owner, repo };
}

function pickWindowsManager(app: AppEntity): { manager: 'Winget' | 'Scoop'; rawId: string } | null {
  if (hasExplicitInput(app.ecosystems?.winget)) return { manager: 'Winget', rawId: app.ecosystems.winget };
  if (hasExplicitInput(app.ecosystems?.scoop)) return { manager: 'Scoop', rawId: app.ecosystems.scoop };
  return null;
}

function buildUniGetUiLink(app: AppEntity, locale: Locale, base: string): ExternalAppLink | null {
  if (app.id === 'unigetui') return null;
  const picked = pickWindowsManager(app);
  if (!picked) return null;
  const pkgId = sanitizeValue(picked.rawId, false);
  const displayName = sanitizeValue(app.name, true);
  if (!pkgId || !displayName) return null;
  const params = new URLSearchParams({ manager: picked.manager, id: pkgId, name: displayName });
  const uri = `unigetui://package?${params.toString()}`;
  if (!isWithinUriLimit(uri)) return null;
  return {
    id: 'unigetui', toolName: 'UniGetUI', os: 'windows', uri,
    guideHref: `${base}${locale}/app/unigetui/`, guideExternal: false,
  };
}

function buildKomiStoreLinks(app: AppEntity, locale: Locale, base: string): ExternalAppLink[] {
  if (app.id === 'komi-store') return [];
  const parsed = parseSafeRepo(app.repo);
  if (!parsed) return [];
  const uri = `githubstore://repo/${parsed.owner}/${parsed.repo}`;
  if (!isWithinUriLimit(uri)) return [];
  const guideHref = `${base}${locale}/app/komi-store/`;
  return KOMI_PLATFORMS.filter((os) => app.platforms.includes(os)).map((os) => ({
    id: 'komi-store', toolName: 'Komi Store', os, uri, guideHref, guideExternal: false,
  }));
}

function deriveApkFilterRegex(app: AppEntity): string {
  const apks = (app.assets ?? []).filter((asset) => asset.os === 'android' && asset.format === 'apk');
  if (apks.length <= 1) return '';
  if (apks.some((asset) => asset.arch === 'arm64')) return '(arm64|aarch64).*\\.apk$';
  return apks.some((asset) => asset.variant === 'foss') ? '(foss|fdroid|libre).*\\.apk$' : '';
}

function parseOptionalFdroid(raw: string | null | undefined): { valid: boolean; value: string | null } {
  if (!hasExplicitInput(raw)) return { valid: true, value: null };
  const cleaned = sanitizeValue(raw, false);
  return cleaned && ANDROID_PKG_RE.test(cleaned)
    ? { valid: true, value: cleaned }
    : { valid: false, value: null };
}

function buildDefaultObtainiumUri(
  app: AppEntity, repo: { owner: string; repo: string }, safeName: string, safeFdroid: string | null,
): string | null {
  const safeAppId = sanitizeValue(app.id, false);
  if (!safeAppId) return null;
  const apkFilterRegEx = deriveApkFilterRegex(app);
  const additionalSettings = JSON.stringify({
    ...OBTAINIUM_BASE_SETTINGS,
    ...(apkFilterRegEx ? { apkFilterRegEx } : {}),
  });
  const entry = {
    id: safeFdroid ?? safeAppId,
    url: `https://github.com/${repo.owner}/${repo.repo}`,
    author: repo.owner,
    name: safeName.slice(0, 100),
    additionalSettings,
  };
  return `${OBTAINIUM_PREFIX}${encodeURIComponent(JSON.stringify(entry))}`;
}

function isValidObtainiumUri(uri: string | null): uri is string {
  return (
    typeof uri === 'string' &&
    uri.startsWith(OBTAINIUM_PREFIX) &&
    uri.length > OBTAINIUM_PREFIX.length &&
    isWithinUriLimit(uri)
  );
}

function buildObtainiumLink(
  app: AppEntity, locale: Locale, base: string, options?: BuildExternalLinksOptions,
): ExternalAppLink | null {
  if (app.id === 'obtainium' || !app.platforms.includes('android')) return null;
  const parsed = parseSafeRepo(app.repo);
  const safeName = sanitizeValue(app.name, true);
  const fdroid = parseOptionalFdroid(app.ecosystems?.fdroid);
  if (!parsed || !safeName || !fdroid.valid) return null;
  let uri: string | null = null;
  try {
    uri = options?.buildObtainiumUri
      ? options.buildObtainiumUri(app)
      : buildDefaultObtainiumUri(app, parsed, safeName, fdroid.value);
  } catch {
    return null;
  }
  if (!isValidObtainiumUri(uri)) return null;
  return {
    id: 'obtainium', toolName: 'Obtainium', os: 'android', uri,
    guideHref: `${base}${locale}/app/obtainium/`, guideExternal: false,
  };
}

function buildFlathubLink(app: AppEntity): ExternalAppLink | null {
  const flathubId = sanitizeValue(app.ecosystems?.flathub, false);
  if (!flathubId || !FLATHUB_ID_RE.test(flathubId)) return null;
  const uri = `appstream://${flathubId}`;
  if (!isWithinUriLimit(uri)) return null;
  return {
    id: 'flathub', toolName: 'Flathub', os: 'linux', uri,
    guideHref: `https://flathub.org/apps/${encodeURIComponent(flathubId)}`, guideExternal: true,
  };
}

export function buildExternalAppLinks(
  app: AppEntity, locale: Locale, basePath: string, options?: BuildExternalLinksOptions,
): ExternalAppLink[] {
  if (app.trust?.frozen === true) return [];
  const base = normalizeBase(basePath);
  const singleLinks = [
    buildUniGetUiLink(app, locale, base),
    buildObtainiumLink(app, locale, base, options),
    buildFlathubLink(app),
  ].filter((link): link is ExternalAppLink => link !== null);
  return [...singleLinks, ...buildKomiStoreLinks(app, locale, base)];
}

export function buildExternalAppLinksForOs(
  app: AppEntity, os: PlatformOs, locale: Locale, basePath: string, options?: BuildExternalLinksOptions,
): ExternalAppLink[] {
  return buildExternalAppLinks(app, locale, basePath, options).filter((link) => link.os === os);
}

export function groupExternalAppLinksByOs(links: readonly ExternalAppLink[]): ExternalAppLinkGroup[] {
  return OS_ORDER.map((os) => ({ os, links: links.filter((link) => link.os === os) })).filter(
    (group) => group.links.length > 0,
  );
}
