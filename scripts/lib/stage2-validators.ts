import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  CatalogMinSchema,
  LatestVersionsSchema,
  RepoLockStateSchema,
  type RepoLockState,
} from '@reldock/schema';
import { ICON_SIZE_PX, inspectWebpIcon, type SnapshotFile } from '../../packages/pipeline/src/index.js';

export const LATEST_VERSIONS_GZIP_LIMIT = 5 * 1024;

export interface TopLevelAuditResult {
  catalogCount: number;
  catalogOk: boolean;
  latestOk: boolean;
  latestBytes: number;
  latestGzipBytes: number;
  locks: RepoLockState | null;
  snapshotAppsCount: number;
  allFeedValid: boolean;
}

export function validateSvgBadge(content: string): boolean {
  const lower = content.toLowerCase();
  const withoutXmlns = lower.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
  return (
    content.trimStart().startsWith('<svg ') &&
    content.includes('</svg>') &&
    !lower.includes('<script') &&
    !lower.includes('javascript:') &&
    !lower.includes('<foreignobject') &&
    !withoutXmlns.includes('http://') &&
    !withoutXmlns.includes('https://')
  );
}

export function validateAtomXml(content: string, minEntries: number): boolean {
  const opens = (content.match(/<entry>/g) ?? []).length;
  const closes = (content.match(/<\/entry>/g) ?? []).length;
  return (
    content.startsWith('<?xml version="1.0"') &&
    content.includes('<feed xmlns="http://www.w3.org/2005/Atom">') &&
    content.includes('</feed>') &&
    opens === closes &&
    opens >= minEntries
  );
}

export function loadJsonChecked(filePath: string, errors: string[]): unknown | null {
  if (!existsSync(filePath)) {
    errors.push(`Missing artifact: ${filePath}`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${filePath}: ${(err as Error).message}`);
    return null;
  }
}

export async function inspectAppIconChecked(
  id: string,
  iconsDir: string,
  errors: string[],
): Promise<{ dataUri: string; bytes: number; meta: string }> {
  const iconPath = join(iconsDir, `${id}.webp`);
  if (!existsSync(iconPath)) {
    errors.push(`Missing 96x96 WebP icon: icons/${id}.webp`);
    return { dataUri: '', bytes: 0, meta: 'missing' };
  }
  const info = await inspectWebpIcon(iconPath);
  const meta = `${info.width}×${info.height} ${info.format}`;
  if (info.format !== 'webp' || info.width !== ICON_SIZE_PX || info.height !== ICON_SIZE_PX) {
    errors.push(`Icon ${id}.webp invalid spec: ${meta}`);
  }
  return { dataUri: `data:image/webp;base64,${info.base64}`, bytes: info.bytes, meta };
}

function auditLatestVersions(
  apiDir: string,
  errors: string[],
): { ok: boolean; bytes: number; gzipBytes: number } {
  const latestPath = join(apiDir, 'latest-versions.json');
  const text = existsSync(latestPath) ? readFileSync(latestPath, 'utf8') : '';
  const raw = loadJsonChecked(latestPath, errors);
  const parsed = raw ? LatestVersionsSchema.safeParse(raw) : null;
  if (raw && !parsed?.success) errors.push('latest-versions.json failed LatestVersionsSchema');
  const buf = Buffer.from(text, 'utf8');
  const gzipBytes = buf.length > 0 ? gzipSync(buf).length : 0;
  if (gzipBytes >= LATEST_VERSIONS_GZIP_LIMIT) {
    errors.push(`latest-versions.json gzip ${gzipBytes}B exceeds ${LATEST_VERSIONS_GZIP_LIMIT}B`);
  }
  return {
    ok: Boolean(parsed?.success && gzipBytes > 0 && gzipBytes < LATEST_VERSIONS_GZIP_LIMIT),
    bytes: buf.length,
    gzipBytes,
  };
}

function auditCatalogFile(
  apiDir: string,
  expectedApps: number,
  errors: string[],
): { count: number; ok: boolean } {
  const raw = loadJsonChecked(join(apiDir, 'catalog.min.json'), errors);
  const parsed = raw ? CatalogMinSchema.safeParse(raw) : null;
  if (raw && !parsed?.success) errors.push('catalog.min.json failed CatalogMinSchema');
  const count = parsed?.success ? parsed.data.apps.length : 0;
  return { count, ok: Boolean(parsed?.success && count === expectedApps) };
}

function auditLocksFile(dataDir: string, errors: string[]): RepoLockState | null {
  const raw = loadJsonChecked(join(dataDir, 'repo-locks.json'), errors);
  const parsed = raw ? RepoLockStateSchema.safeParse(raw) : null;
  if (raw && !parsed?.success) errors.push('data/repo-locks.json failed RepoLockStateSchema');
  return parsed?.success ? parsed.data : null;
}

export function auditTopLevelFiles(
  apiDir: string,
  dataDir: string,
  expectedApps: number,
  errors: string[],
): TopLevelAuditResult {
  const catalog = auditCatalogFile(apiDir, expectedApps, errors);
  const latest = auditLatestVersions(apiDir, errors);
  const locks = auditLocksFile(dataDir, errors);
  const snapshot = loadJsonChecked(join(dataDir, 'snapshot.json'), errors) as SnapshotFile | null;
  const allFeedPath = join(apiDir, 'feeds', 'all.xml');
  const allFeedValid =
    existsSync(allFeedPath) && validateAtomXml(readFileSync(allFeedPath, 'utf8'), expectedApps);
  if (!allFeedValid) errors.push('feeds/all.xml missing or invalid Atom 1.0 XML');

  return {
    catalogCount: catalog.count,
    catalogOk: catalog.ok,
    latestOk: latest.ok,
    latestBytes: latest.bytes,
    latestGzipBytes: latest.gzipBytes,
    locks,
    snapshotAppsCount: snapshot?.apps?.length ?? 0,
    allFeedValid,
  };
}
