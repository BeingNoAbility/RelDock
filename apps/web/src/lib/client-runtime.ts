import type { LatestVersions } from '@reldock/schema';
import type { InstalledAppsMap } from './storage';

let latestCache: Promise<LatestVersions> | null = null;

function parseLatestVersionsPayload(raw: unknown): LatestVersions {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid latest-versions payload');
  }
  const result: LatestVersions = {};
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const obj = entry as Record<string, unknown>;
    if (
      typeof obj.tag === 'string' &&
      typeof obj.publishedAt === 'string' &&
      typeof obj.url === 'string'
    ) {
      result[id] = {
        tag: obj.tag,
        publishedAt: obj.publishedAt,
        url: obj.url,
        ...(typeof obj.frozen === 'boolean' ? { frozen: obj.frozen } : {}),
      };
    }
  }
  return result;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.className = 'sr-only';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function fetchLatestVersions(basePath: string): Promise<LatestVersions> {
  if (!latestCache) {
    const normalized = basePath.endsWith('/') ? basePath : `${basePath}/`;
    latestCache = fetch(`${normalized}api/v1/latest-versions.json`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json();
      })
      .then((json: unknown) => parseLatestVersionsPayload(json))
      .catch((err: unknown) => {
        latestCache = null;
        throw err;
      });
  }
  return latestCache;
}

export function countAvailableUpdates(
  installed: InstalledAppsMap,
  latest: LatestVersions,
): number {
  let updates = 0;
  for (const [id, rec] of Object.entries(installed)) {
    const upstream = latest[id];
    if (upstream && !upstream.frozen && upstream.tag !== rec.tag) {
      updates += 1;
    }
  }
  return updates;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
