import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { performance } from 'node:perf_hooks';
import { auditBundleBudgets } from './web-audit-budgets.js';
import { auditHtmlPage } from './web-audit-html.js';
import { auditManifest, auditServiceWorker } from './web-audit-pwa.js';
import { extractMetaContent, parseCspDirectives, scanHtmlTags } from './web-audit-tokenizer.js';
import {
  DEFAULT_BUDGETS,
  resolveLocalDistPath,
  type AuditBudgets,
  type AuditRuleId,
  type AuditViolation,
  type BundleMetrics,
  type HtmlTagToken,
} from './web-audit-types.js';

export {
  auditBundleBudgets,
  auditHtmlPage,
  auditManifest,
  auditServiceWorker,
  DEFAULT_BUDGETS,
  extractMetaContent,
  parseCspDirectives,
  resolveLocalDistPath,
  scanHtmlTags,
};
export type { AuditBudgets, AuditRuleId, AuditViolation, BundleMetrics, HtmlTagToken };

export interface WebAuditOptions {
  distDir: string;
  expectedBase?: string;
  storagePrefix?: string;
  budgets?: Partial<AuditBudgets>;
}

export interface WebAuditReport {
  passed: boolean;
  distDir: string;
  expectedBase: string;
  storagePrefix: string;
  htmlCount: number;
  elapsedMs: number;
  metrics: BundleMetrics;
  violations: AuditViolation[];
}

export function normalizeBase(raw: string | undefined): string {
  const trimmed = (raw ?? '/').trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const inner = trimmed.replace(/^\/+|\/+$/g, '');
  return inner ? `/${inner}/` : '/';
}

export function sanitizeStoragePrefix(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  const clean = trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
  return clean || null;
}

export function resolveStoragePrefix(
  distDir: string,
  expectedBase: string,
  envPrefix?: string,
): string {
  const fromEnv = sanitizeStoragePrefix(envPrefix);
  if (fromEnv) {
    return fromEnv;
  }
  for (const candidate of ['zh/index.html', 'en/index.html']) {
    const filePath = join(distDir, candidate);
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      continue;
    }
    const tokens = scanHtmlTags(readFileSync(filePath, 'utf8'));
    const fromMeta = sanitizeStoragePrefix(
      extractMetaContent(tokens, 'name', 'reldock-storage-prefix') ?? undefined,
    );
    if (fromMeta) {
      return fromMeta;
    }
  }
  const slug = expectedBase.replace(/^\/+|\/+$/g, '').split('/')[0] ?? '';
  return sanitizeStoragePrefix(slug) ?? 'reldock';
}

export function collectHtmlFiles(distDir: string): string[] {
  const files: string[] = [];
  const walk = (currentDir: string): void => {
    for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        files.push(relative(distDir, fullPath).replace(/\\/g, '/'));
      }
    }
  };
  walk(distDir);
  files.sort();
  return files;
}

function collectHomeScriptHints(tokens: readonly HtmlTagToken[], hints: Set<string>): void {
  for (const token of tokens) {
    if (token.kind !== 'open' || token.name !== 'script') {
      continue;
    }
    const src = token.attrs.get('src') ?? '';
    if (!src.includes('/_astro/')) {
      continue;
    }
    const fileName = basename(src.split(/[?#]/)[0] ?? '');
    if (fileName.endsWith('.js') && !fileName.startsWith('BaseLayout')) {
      hints.add(fileName);
    }
  }
}

function buildMissingDistReport(
  options: WebAuditOptions,
  expectedBase: string,
  started: number,
): WebAuditReport {
  return {
    passed: false,
    distDir: options.distDir,
    expectedBase,
    storagePrefix: sanitizeStoragePrefix(options.storagePrefix) ?? 'reldock',
    htmlCount: 0,
    elapsedMs: performance.now() - started,
    metrics: {
      homeJsGzipBytes: null,
      peekJsGzipBytes: null,
      maxChunkJsGzipBytes: 0,
      maxChunkName: null,
      latestVersionsGzipBytes: null,
      jsChunkCount: 0,
    },
    violations: [
      {
        rule: 'dist-missing',
        file: '.',
        message: `Build output directory does not exist: ${options.distDir}`,
      },
    ],
  };
}

export function auditWebDist(options: WebAuditOptions): WebAuditReport {
  const started = performance.now();
  const expectedBase = normalizeBase(options.expectedBase);
  if (!existsSync(options.distDir) || !statSync(options.distDir).isDirectory()) {
    return buildMissingDistReport(options, expectedBase, started);
  }
  const budgets: AuditBudgets = { ...DEFAULT_BUDGETS, ...options.budgets };
  const storagePrefix = resolveStoragePrefix(options.distDir, expectedBase, options.storagePrefix);
  const htmlFiles = collectHtmlFiles(options.distDir);
  const violations: AuditViolation[] = [];
  const homeScriptHints = new Set<string>();

  if (htmlFiles.length === 0) {
    violations.push({ rule: 'dist-missing', file: '.', message: 'No HTML files found in dist directory' });
  }
  for (const relPath of htmlFiles) {
    const html = readFileSync(join(options.distDir, relPath), 'utf8');
    const pageResult = auditHtmlPage(relPath, html, expectedBase, options.distDir);
    violations.push(...pageResult.violations);
    if (relPath === 'zh/index.html' || relPath === 'en/index.html') {
      collectHomeScriptHints(pageResult.tokens, homeScriptHints);
    }
  }
  violations.push(...auditManifest(options.distDir, expectedBase));
  violations.push(...auditServiceWorker(options.distDir, expectedBase, storagePrefix));
  const bundleAudit = auditBundleBudgets(options.distDir, homeScriptHints, budgets);
  violations.push(...bundleAudit.violations);

  return {
    passed: violations.length === 0,
    distDir: options.distDir,
    expectedBase,
    storagePrefix,
    htmlCount: htmlFiles.length,
    elapsedMs: performance.now() - started,
    metrics: bundleAudit.metrics,
    violations,
  };
}
