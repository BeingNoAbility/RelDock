import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AppEntitySchema,
  type AppEntity,
  type CrossRegistryCheck,
  type RepoLockState,
} from '@reldock/schema';
import { loadRegistry } from '../../packages/pipeline/src/index.js';
import type { FileLineAudit } from './line-audit.js';
import type { Stage2SelfTestResult } from './stage2-self-tests.js';
import {
  auditTopLevelFiles,
  inspectAppIconChecked,
  loadJsonChecked,
  validateAtomXml,
  validateSvgBadge,
  type TopLevelAuditResult,
} from './stage2-validators.js';

export interface ArtifactCheckItem {
  name: string;
  detail: string;
  passed: boolean;
}

export interface AuditedAppRow {
  entity: AppEntity;
  iconDataUri: string;
  iconBytes: number;
  iconMeta: string;
  badgeValid: boolean;
  feedValid: boolean;
  locked: boolean;
}

export interface CrossRegistryRow {
  appId: string;
  appName: string;
  githubTag: string;
  check: CrossRegistryCheck;
}

export interface Stage2ReportData {
  generatedAt: string;
  overallPassed: boolean;
  expectedAppsCount: number;
  syncedAppsCount: number;
  latestVersionsBytes: number;
  latestVersionsGzipBytes: number;
  tierCounts: { A: number; B: number; C: number; frozen: number };
  crossStats: { verified: number; pending: number; unavailable: number; mismatch: number };
  artifactChecks: ArtifactCheckItem[];
  selfTests: Stage2SelfTestResult[];
  crossRows: CrossRegistryRow[];
  appRows: AuditedAppRow[];
  lineAudit: FileLineAudit[];
  errors: string[];
}

function checkLockMatchesEntity(
  locks: RepoLockState | null,
  entity: AppEntity,
  errors: string[],
): boolean {
  const lock = locks?.repos[entity.id];
  const ok = Boolean(
    lock && lock.repository_id === entity.repoDatabaseId && lock.owner_id === entity.ownerId,
  );
  if (!ok) errors.push(`Lock mismatch or missing in repo-locks.json for ${entity.id}`);
  return ok;
}

async function auditSingleAppArtifacts(
  id: string,
  paths: { apiDir: string; iconsDir: string },
  locks: RepoLockState | null,
  errors: string[],
): Promise<AuditedAppRow | null> {
  const rawApp = loadJsonChecked(join(paths.apiDir, 'apps', `${id}.json`), errors);
  if (!rawApp) return null;
  const parsed = AppEntitySchema.safeParse(rawApp);
  if (!parsed.success) {
    errors.push(`apps/${id}.json schema error: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
    return null;
  }
  const badgePath = join(paths.apiDir, 'badges', `${id}.svg`);
  const badgeValid = existsSync(badgePath) && validateSvgBadge(readFileSync(badgePath, 'utf8'));
  if (!badgeValid) errors.push(`Invalid or missing SVG badge: badges/${id}.svg`);

  const feedPath = join(paths.apiDir, 'feeds', `${id}.xml`);
  const feedValid = existsSync(feedPath) && validateAtomXml(readFileSync(feedPath, 'utf8'), 1);
  if (!feedValid) errors.push(`Invalid or missing Atom feed: feeds/${id}.xml`);

  const icon = await inspectAppIconChecked(id, paths.iconsDir, errors);
  const locked = checkLockMatchesEntity(locks, parsed.data, errors);

  return {
    entity: parsed.data,
    iconDataUri: icon.dataUri,
    iconBytes: icon.bytes,
    iconMeta: icon.meta,
    badgeValid,
    feedValid,
    locked,
  };
}

function summarizeMetrics(appRows: readonly AuditedAppRow[]): {
  tierCounts: Stage2ReportData['tierCounts'];
  crossStats: Stage2ReportData['crossStats'];
  crossRows: CrossRegistryRow[];
} {
  const tierCounts = { A: 0, B: 0, C: 0, frozen: 0 };
  const crossStats = { verified: 0, pending: 0, unavailable: 0, mismatch: 0 };
  const crossRows: CrossRegistryRow[] = [];
  for (const row of appRows) {
    if (row.entity.trust.frozen) tierCounts.frozen += 1;
    tierCounts[row.entity.trust.tier] += 1;
    for (const check of row.entity.trust.crossRegistry) {
      crossStats[check.status] += 1;
      crossRows.push({ appId: row.entity.id, appName: row.entity.name, githubTag: row.entity.release.tag, check });
    }
  }
  return { tierCounts, crossStats, crossRows };
}

function buildArtifactChecks(
  top: TopLevelAuditResult,
  appRows: readonly AuditedAppRow[],
  expected: number,
): ArtifactCheckItem[] {
  const validBadges = appRows.filter((r) => r.badgeValid).length;
  const validFeeds = appRows.filter((r) => r.feedValid).length;
  const validIcons = appRows.filter((r) => r.iconMeta === '96×96 webp').length;
  const lockedCount = appRows.filter((r) => r.locked).length;
  return [
    { name: 'catalog.min.json', detail: `${top.catalogCount} apps · CatalogMinSchema`, passed: top.catalogOk },
    { name: 'latest-versions.json', detail: `${top.latestBytes} B raw / ${top.latestGzipBytes} B gzip (< 5 KB)`, passed: top.latestOk },
    { name: 'apps/{id}.json', detail: `${appRows.length}/${expected} 通过 AppEntitySchema`, passed: appRows.length === expected },
    { name: 'badges/{id}.svg', detail: `${validBadges}/${expected} 合法纯静态无脚本 SVG`, passed: validBadges === expected },
    { name: 'feeds/{id}.xml + all.xml', detail: `${validFeeds}/${expected} 单软件源 + 聚合 Atom 1.0`, passed: top.allFeedValid && validFeeds === expected },
    { name: 'icons/{id}.webp', detail: `${validIcons}/${expected} 精确 96×96 本地 WebP`, passed: validIcons === expected },
    { name: 'data/repo-locks.json', detail: `${lockedCount}/${expected} 不可变 repository_id + owner_id 钉扎`, passed: Boolean(top.locks) && lockedCount === expected },
    { name: 'data/snapshot.json', detail: `${top.snapshotAppsCount} apps 聚合快照（供 Stage 3 Astro SSG）`, passed: top.snapshotAppsCount === expected },
  ];
}

export async function auditStage2Artifacts(
  rootDir: string,
  selfTests: Stage2SelfTestResult[],
  lineAudit: FileLineAudit[],
): Promise<Stage2ReportData> {
  const errors: string[] = [];
  const registry = loadRegistry(rootDir);
  const apiDir = join(rootDir, 'apps', 'web', 'public', 'api', 'v1');
  const iconsDir = join(rootDir, 'apps', 'web', 'public', 'icons');
  const top = auditTopLevelFiles(apiDir, join(rootDir, 'data'), registry.apps.length, errors);

  const appRows: AuditedAppRow[] = [];
  for (const app of registry.apps) {
    const row = await auditSingleAppArtifacts(app.id, { apiDir, iconsDir }, top.locks, errors);
    if (row) appRows.push(row);
  }

  const { tierCounts, crossStats, crossRows } = summarizeMetrics(appRows);
  const artifactChecks = buildArtifactChecks(top, appRows, registry.apps.length);
  const overallPassed =
    errors.length === 0 &&
    artifactChecks.every((c) => c.passed) &&
    selfTests.every((t) => t.passed) &&
    lineAudit.every((f) => f.status !== 'error');

  return {
    generatedAt: new Date().toISOString(),
    overallPassed,
    expectedAppsCount: registry.apps.length,
    syncedAppsCount: appRows.length,
    latestVersionsBytes: top.latestBytes,
    latestVersionsGzipBytes: top.latestGzipBytes,
    tierCounts,
    crossStats,
    artifactChecks,
    selfTests,
    crossRows,
    appRows,
    lineAudit,
    errors,
  };
}
