import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditRepositoryLines } from './lib/line-audit.js';
import { auditStage2Artifacts, type Stage2ReportData } from './lib/stage2-audit.js';
import { renderStage2HtmlReport } from './lib/stage2-html.js';
import { runStage2SelfTests } from './lib/stage2-self-tests.js';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..');

function printSummary(data: Stage2ReportData, reportPath: string): void {
  const selfPassed = data.selfTests.filter((t) => t.passed).length;
  const artifactPassed = data.artifactChecks.filter((c) => c.passed).length;
  const warnFiles = data.lineAudit.filter((f) => f.status === 'warn').length;
  const errFiles = data.lineAudit.filter((f) => f.status === 'error').length;

  console.log(
    `[verify:stage2] Apps: ${data.syncedAppsCount}/${data.expectedAppsCount} | Tiers: A=${data.tierCounts.A}, B=${data.tierCounts.B}, C=${data.tierCounts.C}, Frozen=${data.tierCounts.frozen}`,
  );
  console.log(
    `[verify:stage2] Cross-Registry: verified=${data.crossStats.verified}, pending=${data.crossStats.pending}, unavailable=${data.crossStats.unavailable}, mismatch=${data.crossStats.mismatch}`,
  );
  console.log(
    `[verify:stage2] Artifacts: ${artifactPassed}/${data.artifactChecks.length} | latest-versions.json=${data.latestVersionsBytes}B (gzip ${data.latestVersionsGzipBytes}B)`,
  );
  console.log(
    `[verify:stage2] Sentinel & Cross-Registry self-tests: ${selfPassed}/${data.selfTests.length} | Line audit: ${data.lineAudit.length} files (warn=${warnFiles}, err=${errFiles})`,
  );
  console.log(`[verify:stage2] HTML report written to ${reportPath}`);

  for (const err of data.errors) {
    console.error(`  ERROR: ${err}`);
  }
}

async function main(): Promise<void> {
  const selfTests = runStage2SelfTests();
  const lineAudit = auditRepositoryLines(ROOT_DIR);
  const data = await auditStage2Artifacts(ROOT_DIR, selfTests, lineAudit);

  const previewDir = join(ROOT_DIR, '.preview');
  mkdirSync(previewDir, { recursive: true });
  const reportPath = join(previewDir, 'stage2-report.html');
  writeFileSync(reportPath, renderStage2HtmlReport(data), 'utf8');

  printSummary(data, reportPath);
  if (!data.overallPassed) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error(`[verify:stage2] Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
