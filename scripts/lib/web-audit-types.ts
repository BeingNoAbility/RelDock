import { existsSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export type AuditRuleId =
  | 'dist-missing'
  | 'inline-script'
  | 'inline-style-tag'
  | 'inline-style-attr'
  | 'nested-anchor'
  | 'csp-missing'
  | 'csp-unsafe'
  | 'csp-directive'
  | 'base-meta'
  | 'unsafe-url'
  | 'wrong-base-path'
  | 'broken-local-link'
  | 'manifest-invalid'
  | 'sw-invalid'
  | 'bundle-budget'
  | 'frozen-download-leak';

export interface AuditViolation {
  rule: AuditRuleId;
  file: string;
  message: string;
}

export interface AuditBudgets {
  homeEntryJsGzipBytes: number;
  peekChunkJsGzipBytes: number;
  maxSingleJsChunkGzipBytes: number;
  latestVersionsGzipBytes: number;
}

export interface BundleMetrics {
  homeJsGzipBytes: number | null;
  peekJsGzipBytes: number | null;
  maxChunkJsGzipBytes: number;
  maxChunkName: string | null;
  latestVersionsGzipBytes: number | null;
  jsChunkCount: number;
}

export interface HtmlTagToken {
  kind: 'open' | 'close';
  name: string;
  selfClosing: boolean;
  attrs: Map<string, string>;
  body?: string;
}

export const DEFAULT_BUDGETS: AuditBudgets = {
  homeEntryJsGzipBytes: 8 * 1024,
  peekChunkJsGzipBytes: 10 * 1024,
  maxSingleJsChunkGzipBytes: 35 * 1024,
  latestVersionsGzipBytes: 8 * 1024,
};

export function isRegularFile(filePath: string): boolean {
  return existsSync(filePath) && statSync(filePath).isFile();
}

export function resolveLocalDistPath(
  distDir: string,
  expectedBase: string,
  rawUrl: string,
): { ok: true } | { ok: false; rule: 'wrong-base-path' | 'broken-local-link'; message: string } {
  const pathPart = rawUrl.split(/[?#]/)[0] ?? '';
  if (pathPart.startsWith('//') || !pathPart.startsWith(expectedBase)) {
    return {
      ok: false,
      rule: 'wrong-base-path',
      message: `Local URL "${rawUrl}" does not start with expected base "${expectedBase}"`,
    };
  }
  let relPath: string;
  try {
    relPath = decodeURIComponent(pathPart.slice(expectedBase.length));
  } catch {
    return {
      ok: false,
      rule: 'broken-local-link',
      message: `Malformed percent-encoding in local URL "${rawUrl}"`,
    };
  }
  const distRoot = resolve(distDir);
  const candidate = resolve(distRoot, relPath);
  const relCheck = relative(distRoot, candidate);
  if (relCheck.startsWith('..') || relCheck.includes('..\\') || relCheck.includes('../')) {
    return {
      ok: false,
      rule: 'broken-local-link',
      message: `Local URL "${rawUrl}" escapes dist directory`,
    };
  }
  const endsWithSlash = relPath === '' || relPath.endsWith('/');
  const exists = endsWithSlash
    ? isRegularFile(join(candidate, 'index.html'))
    : isRegularFile(candidate) || isRegularFile(join(candidate, 'index.html'));
  if (!exists) {
    return {
      ok: false,
      rule: 'broken-local-link',
      message: `Broken local reference "${rawUrl}" (target not found in dist)`,
    };
  }
  return { ok: true };
}
