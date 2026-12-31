import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  DEFAULT_BUDGETS,
  isRegularFile,
  type AuditBudgets,
  type AuditViolation,
  type BundleMetrics,
} from './web-audit-types.js';

interface JsChunkInfo {
  name: string;
  buf: Buffer;
  gz: number;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function isHomeChunk(name: string, homeScriptHints: ReadonlySet<string>): boolean {
  return (
    /^index\.astro.*script.*\.js$/i.test(name) ||
    /^home[-_.]?.*\.js$/i.test(name) ||
    homeScriptHints.has(name)
  );
}

function readAstroJsChunks(distDir: string): JsChunkInfo[] {
  const astroDir = join(distDir, '_astro');
  if (!existsSync(astroDir) || !statSync(astroDir).isDirectory()) {
    return [];
  }
  return readdirSync(astroDir)
    .filter((name) => name.endsWith('.js'))
    .sort()
    .map((name) => {
      const buf = readFileSync(join(astroDir, name));
      return { name, buf, gz: gzipSync(buf, { level: 9 }).length };
    });
}

function findPeekChunk(
  chunks: readonly JsChunkInfo[],
  homeScriptHints: ReadonlySet<string>,
): JsChunkInfo | undefined {
  const byName = chunks.find((c) => /peek/i.test(c.name));
  if (byName) {
    return byName;
  }
  return chunks.find(
    (c) =>
      !isHomeChunk(c.name, homeScriptHints) &&
      !/^stack\.astro/i.test(c.name) &&
      c.buf.toString('utf8').includes('aria-modal'),
  );
}

function checkJsChunks(
  chunks: readonly JsChunkInfo[],
  homeScriptHints: ReadonlySet<string>,
  budgets: AuditBudgets,
  metrics: BundleMetrics,
  violations: AuditViolation[],
): void {
  for (const chunk of chunks) {
    if (chunk.gz > metrics.maxChunkJsGzipBytes) {
      metrics.maxChunkJsGzipBytes = chunk.gz;
      metrics.maxChunkName = chunk.name;
    }
    if (chunk.gz > budgets.maxSingleJsChunkGzipBytes) {
      violations.push({
        rule: 'bundle-budget',
        file: `_astro/${chunk.name}`,
        message: `JS chunk gzip ${formatKb(chunk.gz)} exceeds cap ${formatKb(budgets.maxSingleJsChunkGzipBytes)}`,
      });
    }
    if (isHomeChunk(chunk.name, homeScriptHints)) {
      metrics.homeJsGzipBytes = Math.max(metrics.homeJsGzipBytes ?? 0, chunk.gz);
      if (chunk.gz > budgets.homeEntryJsGzipBytes) {
        violations.push({
          rule: 'bundle-budget',
          file: `_astro/${chunk.name}`,
          message: `Home entry JS gzip ${formatKb(chunk.gz)} exceeds budget ${formatKb(budgets.homeEntryJsGzipBytes)}`,
        });
      }
    }
  }
  const peekChunk = findPeekChunk(chunks, homeScriptHints);
  if (peekChunk) {
    metrics.peekJsGzipBytes = peekChunk.gz;
    if (peekChunk.gz > budgets.peekChunkJsGzipBytes) {
      violations.push({
        rule: 'bundle-budget',
        file: `_astro/${peekChunk.name}`,
        message: `Peek chunk JS gzip ${formatKb(peekChunk.gz)} exceeds budget ${formatKb(budgets.peekChunkJsGzipBytes)}`,
      });
    }
  }
}

export function auditBundleBudgets(
  distDir: string,
  homeScriptHints: ReadonlySet<string>,
  budgets: AuditBudgets = DEFAULT_BUDGETS,
): { violations: AuditViolation[]; metrics: BundleMetrics } {
  const violations: AuditViolation[] = [];
  const chunks = readAstroJsChunks(distDir);
  const metrics: BundleMetrics = {
    homeJsGzipBytes: null,
    peekJsGzipBytes: null,
    maxChunkJsGzipBytes: 0,
    maxChunkName: null,
    latestVersionsGzipBytes: null,
    jsChunkCount: chunks.length,
  };

  checkJsChunks(chunks, homeScriptHints, budgets, metrics, violations);

  const latestPath = join(distDir, 'api', 'v1', 'latest-versions.json');
  if (isRegularFile(latestPath)) {
    const gz = gzipSync(readFileSync(latestPath), { level: 9 }).length;
    metrics.latestVersionsGzipBytes = gz;
    if (gz > budgets.latestVersionsGzipBytes) {
      violations.push({
        rule: 'bundle-budget',
        file: 'api/v1/latest-versions.json',
        message: `latest-versions.json gzip ${formatKb(gz)} exceeds budget ${formatKb(budgets.latestVersionsGzipBytes)}`,
      });
    }
  }

  return { violations, metrics };
}
