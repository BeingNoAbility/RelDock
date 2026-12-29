import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppRegistryEntry } from '@reldock/schema';
import {
  ICON_FETCH_TIMEOUT_MS,
  describeIconFetchError,
  fetchAndNormalizeIcon,
  isAllowedIconUrl,
  renderFallbackIconWebp,
} from './icon-normalizer.js';
import type { FetchLike, GitHubRepoMetadata, IconOrigin, IconResult } from './types.js';

export const FLATHUB_APPSTREAM_BASE = 'https://flathub.org/api/v2/appstream';
export const FDROID_REPO_BASE = 'https://f-droid.org/repo';

const SAFE_PACKAGE_ID_RE = /^[A-Za-z0-9._-]+$/;

export interface IconResolveOptions {
  fetchImpl?: FetchLike;
  skipFetch?: boolean;
  timeoutMs?: number;
}

export interface IconResolveInput {
  entry: AppRegistryEntry;
  repoMeta: Pick<GitHubRepoMetadata, 'ownerType' | 'ownerAvatarUrl'>;
}

interface ResolvedIconBuffer {
  buffer: Buffer;
  origin: Exclude<IconOrigin, 'fallback-monogram'>;
}

export function buildFdroidIconUrl(fdroidId: string): string | null {
  const trimmed = fdroidId.trim();
  if (!trimmed || !SAFE_PACKAGE_ID_RE.test(trimmed)) return null;
  return `${FDROID_REPO_BASE}/${encodeURIComponent(trimmed)}/en-US/icon.png`;
}

async function extractFlathubIconFromResponse(
  res: Response,
): Promise<{ url: string | null; reason?: string }> {
  if (!res.ok) return { url: null, reason: `HTTP ${res.status}` };
  if (res.url && !isAllowedIconUrl(res.url)) {
    return { url: null, reason: 'redirected to disallowed host' };
  }
  const payload = (await res.json()) as { icon?: unknown } | null;
  const rawIcon = typeof payload?.icon === 'string' ? payload.icon.trim() : '';
  if (!rawIcon) return { url: null, reason: 'missing icon field in AppStream response' };
  if (!isAllowedIconUrl(rawIcon)) {
    return { url: null, reason: 'AppStream icon URL is not on allowlist' };
  }
  return { url: rawIcon };
}

export async function fetchFlathubIconUrl(
  flathubId: string,
  opts: IconResolveOptions = {},
): Promise<{ url: string | null; reason?: string }> {
  const trimmed = flathubId.trim();
  if (!trimmed || !SAFE_PACKAGE_ID_RE.test(trimmed)) {
    return { url: null, reason: 'invalid Flathub app id' };
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? ICON_FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = `${FLATHUB_APPSTREAM_BASE}/${encodeURIComponent(trimmed)}`;
    const res = await fetchImpl(endpoint, {
      headers: { 'User-Agent': 'RelDock-Pipeline/0.1' },
      signal: controller.signal,
    });
    return await extractFlathubIconFromResponse(res);
  } catch (err) {
    return { url: null, reason: describeIconFetchError(err, timeoutMs) };
  } finally {
    clearTimeout(timer);
  }
}

async function tryIconCandidate(
  origin: Exclude<IconOrigin, 'fallback-monogram'>,
  url: string,
  opts: IconResolveOptions,
  warnings: string[],
): Promise<ResolvedIconBuffer | null> {
  const result = await fetchAndNormalizeIcon(url, opts);
  if (result.ok) return { buffer: result.buffer, origin };
  warnings.push(`icon[${origin}] degraded (${result.reason})`);
  return null;
}

async function tryEcosystemSources(
  entry: AppRegistryEntry,
  opts: IconResolveOptions,
  warnings: string[],
): Promise<ResolvedIconBuffer | null> {
  const flathubId = entry.ecosystems?.flathub;
  if (flathubId) {
    const resolved = await fetchFlathubIconUrl(flathubId, opts);
    if (resolved.url) {
      const hit = await tryIconCandidate('flathub', resolved.url, opts, warnings);
      if (hit) return hit;
    } else {
      warnings.push(`icon[flathub] degraded (${resolved.reason ?? 'unavailable'})`);
    }
  }

  const fdroidId = entry.ecosystems?.fdroid;
  if (fdroidId) {
    const fdroidUrl = buildFdroidIconUrl(fdroidId);
    if (fdroidUrl) {
      const hit = await tryIconCandidate('fdroid', fdroidUrl, opts, warnings);
      if (hit) return hit;
    } else {
      warnings.push('icon[fdroid] degraded (invalid F-Droid package id)');
    }
  }
  return null;
}

async function resolveFromExternalChain(
  input: IconResolveInput,
  opts: IconResolveOptions,
  warnings: string[],
): Promise<ResolvedIconBuffer | null> {
  const { entry, repoMeta } = input;

  // Priority 1: Explicit curated iconUrl (strictly < 10% parent-company org repos)
  if (entry.iconUrl) {
    const hit = await tryIconCandidate('icon-url', entry.iconUrl, opts, warnings);
    if (hit) return hit;
  }

  // Priority 2: Official ecosystem stores (Flathub AppStream -> F-Droid)
  const ecoHit = await tryEcosystemSources(entry, opts, warnings);
  if (ecoHit) return ecoHit;

  // Priority 3: GitHub Organization avatar ONLY (strictly refuse personal User avatars)
  if (repoMeta.ownerType === 'Organization' && repoMeta.ownerAvatarUrl) {
    const hit = await tryIconCandidate('org-avatar', repoMeta.ownerAvatarUrl, opts, warnings);
    if (hit) return hit;
  }

  return null;
}

export async function syncResolvedAppIcon(
  input: IconResolveInput,
  iconsDir: string,
  opts: IconResolveOptions = {},
): Promise<IconResult> {
  mkdirSync(iconsDir, { recursive: true });
  const { id, name } = input.entry;
  const filePath = join(iconsDir, `${id}.webp`);
  const warnings: string[] = [];

  if (!opts.skipFetch) {
    const resolved = await resolveFromExternalChain(input, opts, warnings);
    if (resolved) {
      writeFileSync(filePath, resolved.buffer);
      return {
        iconPath: `icons/${id}.webp`,
        filePath,
        source: 'fetched',
        origin: resolved.origin,
        bytes: resolved.buffer.length,
        ...(warnings.length > 0 ? { warnings } : {}),
      };
    }
  }

  // Priority 4: Deterministic 2-letter low-saturation fog monogram fallback
  const fallback = await renderFallbackIconWebp(id, name);
  writeFileSync(filePath, fallback);
  return {
    iconPath: `icons/${id}.webp`,
    filePath,
    source: 'fallback',
    origin: 'fallback-monogram',
    bytes: fallback.length,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
