import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAppsAgainstDenylist, runDenylistSelfTests } from './lib/denylist-check.js';
import { auditRepositoryLines } from './lib/line-audit.js';
import { runMatcherBenchmark } from './lib/matcher-benchmark.js';
import {
  validateApps,
  validateCategories,
  validateDenylist,
  validateOptionalCollections,
  type CollectionsValidationResult,
} from './lib/registry-check.js';
import {
  renderStage1HtmlReport,
  type RegistryAuditSummary,
  type Stage1ReportData,
} from './lib/stage1-html.js';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..');

function printCliReport(
  data: Stage1ReportData,
  collections: CollectionsValidationResult,
  reportPath: string,
): void {
  const { registry, matcher, lineAudit } = data;
  const selfPassed = registry.denylistSelfTests.filter((t) => t.passed).length;
  const warnCount = lineAudit.filter((f) => f.status === 'warn').length;
  const errCount = lineAudit.filter((f) => f.status === 'error').length;

  console.log(
    `[verify:stage1] Registry: categories=${registry.categoriesStatus}(${registry.categoriesCount}), denylist=${registry.denylistStatus}, apps=${registry.appsStatus}(${registry.appsCount}), collections=${collections.status}(${collections.count})`,
  );
  console.log(
    `[verify:stage1] Denylist self-tests: ${selfPassed}/${registry.denylistSelfTests.length} passed, registry violations=${registry.denylistViolations.length}`,
  );
  console.log(
    `[verify:stage1] Matcher benchmark: ${matcher.passedChecks}/${matcher.totalChecks} (${(matcher.accuracy * 100).toFixed(2)}%) across ${matcher.totalAssets} real assets`,
  );
  console.log(
    `[verify:stage1] Line audit: ${lineAudit.length} files checked, warnings=${warnCount}, errors=${errCount}`,
  );
  console.log(`[verify:stage1] HTML report written to ${reportPath}`);

  for (const warn of collections.warnings) console.warn(`  WARN: ${warn}`);
  for (const err of registry.errors) console.error(`  ERROR: ${err}`);
  for (const v of registry.denylistViolations) {
    console.error(`  DENYLIST VIOLATION: ${v.id} (${v.repo}) -> ${v.reasons.join(', ')}`);
  }
}

function main(): void {
  const errors: string[] = [];
  const registryDir = join(ROOT_DIR, 'registry');
  const categories = validateCategories(join(registryDir, 'categories.yaml'), errors);
  const denylist = validateDenylist(join(registryDir, 'denylist.yaml'), errors);
  const apps = validateApps(
    join(registryDir, 'apps.yaml'),
    new Set(categories.items.map((c) => c.id)),
    errors,
  );
  const collections = validateOptionalCollections(
    join(registryDir, 'collections.yaml'),
    new Set(apps.items.map((a) => a.id)),
    errors,
  );

  const denylistViolations = checkAppsAgainstDenylist(apps.items, denylist.data);
  const denylistSelfTests = runDenylistSelfTests(denylist.data);
  const matcher = runMatcherBenchmark();
  const lineAudit = auditRepositoryLines(ROOT_DIR);

  const registry: RegistryAuditSummary = {
    categoriesStatus: categories.status,
    categoriesCount: categories.items.length,
    categories: categories.items,
    denylistStatus: denylist.status,
    denylistStats: {
      keywords: denylist.data.blockedKeywords.length,
      topics: denylist.data.blockedTopics.length,
      repos: denylist.data.blockedRepos.length,
    },
    appsStatus: apps.status,
    appsCount: apps.items.length,
    apps: apps.items,
    errors,
    denylistViolations,
    denylistSelfTests,
  };

  const overallPassed =
    errors.length === 0 &&
    denylistViolations.length === 0 &&
    denylistSelfTests.every((t) => t.passed) &&
    matcher.accuracy >= 0.95 &&
    lineAudit.every((f) => f.status !== 'error');

  const data: Stage1ReportData = {
    generatedAt: new Date().toISOString(),
    overallPassed,
    registry,
    matcher,
    lineAudit,
  };

  const previewDir = join(ROOT_DIR, '.preview');
  mkdirSync(previewDir, { recursive: true });
  const reportPath = join(previewDir, 'stage1-report.html');
  writeFileSync(reportPath, renderStage1HtmlReport(data), 'utf8');
  printCliReport(data, collections, reportPath);
  if (!overallPassed) process.exitCode = 1;
}

main();
