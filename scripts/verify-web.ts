import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditWebDist, type WebAuditReport } from './lib/web-audit.js';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..');
const DEFAULT_DIST_DIR = resolve(ROOT_DIR, 'apps', 'web', 'dist');

function formatKb(bytes: number | null): string {
  return bytes === null ? 'n/a' : `${(bytes / 1024).toFixed(2)} KB`;
}

function resolveDistDir(argv: readonly string[]): string {
  const idx = argv.indexOf('--dist');
  const cliArg = idx !== -1 ? argv[idx + 1] : undefined;
  const raw = cliArg ?? process.env.RELDOCK_DIST_DIR;
  return raw ? resolve(raw) : DEFAULT_DIST_DIR;
}

function printReport(report: WebAuditReport): void {
  const { metrics } = report;
  const status = report.passed ? 'PASS' : 'FAIL';
  console.log(
    `[verify:web] ${status} (${report.elapsedMs.toFixed(0)}ms) | html=${report.htmlCount} | base=${report.expectedBase} | prefix=${report.storagePrefix}`,
  );
  console.log(
    `[verify:web] Budgets (gzip): home=${formatKb(metrics.homeJsGzipBytes)}, peek=${formatKb(metrics.peekJsGzipBytes)}, maxChunk=${formatKb(metrics.maxChunkJsGzipBytes)} (${metrics.maxChunkName ?? 'n/a'}), latest-versions=${formatKb(metrics.latestVersionsGzipBytes)}`,
  );
  if (report.violations.length > 0) {
    console.error(`[verify:web] Found ${report.violations.length} violation(s):`);
    for (const v of report.violations.slice(0, 50)) {
      console.error(`  [${v.rule}] ${v.file}: ${v.message}`);
    }
    if (report.violations.length > 50) {
      console.error(`  ... and ${report.violations.length - 50} more`);
    }
  }
}

function main(): void {
  const report = auditWebDist({
    distDir: resolveDistDir(process.argv.slice(2)),
    expectedBase: process.env.RELDOCK_BASE,
    storagePrefix: process.env.RELDOCK_STORAGE_PREFIX,
  });
  printReport(report);
  if (!report.passed) {
    process.exitCode = 1;
  }
}

main();
