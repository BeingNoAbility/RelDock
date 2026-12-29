import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import {
  AppRegistryListSchema,
  CategoriesSchema,
  DenylistSchema,
  type AppRegistryEntry,
  type CategoryEntry,
  type Denylist,
} from '@reldock/schema';
import {
  FALLBACK_DENYLIST,
  checkAppsAgainstDenylist,
  runDenylistSelfTests,
} from './lib/denylist-check.js';
import { auditRepositoryLines } from './lib/line-audit.js';
import { runMatcherBenchmark } from './lib/matcher-benchmark.js';
import {
  renderStage1HtmlReport,
  type RegistryAuditSummary,
  type Stage1ReportData,
} from './lib/stage1-html.js';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..');

function loadYamlIfExists(filePath: string): { exists: boolean; data?: unknown; error?: string } {
  if (!existsSync(filePath)) {
    return { exists: false };
  }
  try {
    return { exists: true, data: YAML.parse(readFileSync(filePath, 'utf8')) };
  } catch (err) {
    return { exists: true, error: `${filePath}: ${(err as Error).message}` };
  }
}

function validateCategories(
  filePath: string,
  errors: string[],
): { status: 'ok' | 'missing' | 'error'; items: CategoryEntry[] } {
  const loaded = loadYamlIfExists(filePath);
  if (!loaded.exists) {
    return { status: 'missing', items: [] };
  }
  if (loaded.error) {
    errors.push(loaded.error);
    return { status: 'error', items: [] };
  }
  const parsed = CategoriesSchema.safeParse(loaded.data);
  if (!parsed.success) {
    errors.push(`categories.yaml: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
    return { status: 'error', items: [] };
  }
  return { status: 'ok', items: parsed.data };
}

function validateDenylist(
  filePath: string,
  errors: string[],
): { status: 'ok' | 'missing' | 'error'; data: Denylist } {
  const loaded = loadYamlIfExists(filePath);
  if (!loaded.exists) {
    return { status: 'missing', data: FALLBACK_DENYLIST };
  }
  if (loaded.error) {
    errors.push(loaded.error);
    return { status: 'error', data: FALLBACK_DENYLIST };
  }
  const parsed = DenylistSchema.safeParse(loaded.data);
  if (!parsed.success) {
    errors.push(`denylist.yaml: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
    return { status: 'error', data: FALLBACK_DENYLIST };
  }
  return { status: 'ok', data: parsed.data };
}

function validateApps(
  filePath: string,
  validCategoryIds: ReadonlySet<string>,
  errors: string[],
): { status: 'ok' | 'missing' | 'error'; items: AppRegistryEntry[] } {
  const loaded = loadYamlIfExists(filePath);
  if (!loaded.exists) {
    return { status: 'missing', items: [] };
  }
  if (loaded.error) {
    errors.push(loaded.error);
    return { status: 'error', items: [] };
  }
  const parsed = AppRegistryListSchema.safeParse(loaded.data);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    errors.push(`apps.yaml: ${details}`);
    return { status: 'error', items: [] };
  }
  if (validCategoryIds.size > 0) {
    for (const app of parsed.data) {
      for (const cat of app.categories) {
        if (!validCategoryIds.has(cat)) {
          errors.push(`apps.yaml: app "${app.id}" references unknown category "${cat}"`);
        }
      }
    }
  }
  return { status: errors.length === 0 ? 'ok' : 'error', items: parsed.data };
}

function printCliReport(data: Stage1ReportData, reportPath: string): void {
  const { registry, matcher, lineAudit } = data;
  const selfPassed = registry.denylistSelfTests.filter((t) => t.passed).length;
  const warnCount = lineAudit.filter((f) => f.status === 'warn').length;
  const errCount = lineAudit.filter((f) => f.status === 'error').length;

  console.log(
    `[verify:stage1] Registry: categories=${registry.categoriesStatus}(${registry.categoriesCount}), denylist=${registry.denylistStatus}, apps=${registry.appsStatus}(${registry.appsCount})`,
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

  for (const err of registry.errors) {
    console.error(`  ERROR: ${err}`);
  }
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
  printCliReport(data, reportPath);

  if (!overallPassed) {
    process.exitCode = 1;
  }
}

main();
