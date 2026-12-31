import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isRegularFile, resolveLocalDistPath, type AuditViolation } from './web-audit-types.js';

const MANIFEST_FILE = 'manifest.webmanifest';
const SW_FILE = 'sw.js';

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function checkManifestIcons(
  icons: unknown,
  distDir: string,
  expectedBase: string,
  violations: AuditViolation[],
): void {
  if (!Array.isArray(icons)) {
    return;
  }
  for (const item of icons) {
    const src = asRecord(item)?.src;
    if (typeof src === 'string' && src.startsWith('/')) {
      const check = resolveLocalDistPath(distDir, expectedBase, src);
      if (!check.ok) {
        violations.push({ rule: 'manifest-invalid', file: MANIFEST_FILE, message: check.message });
      }
    }
  }
}

function auditManifestShortcuts(
  shortcuts: unknown,
  distDir: string,
  expectedBase: string,
  violations: AuditViolation[],
): void {
  if (!Array.isArray(shortcuts) || shortcuts.length < 2) {
    violations.push({
      rule: 'manifest-invalid',
      file: MANIFEST_FILE,
      message: 'Manifest must declare at least 2 shortcuts',
    });
    return;
  }
  for (const item of shortcuts) {
    const rec = asRecord(item);
    const url = rec?.url;
    if (typeof url !== 'string' || !url.startsWith(expectedBase)) {
      violations.push({
        rule: 'manifest-invalid',
        file: MANIFEST_FILE,
        message: `Shortcut url "${String(url)}" must start with "${expectedBase}"`,
      });
    } else {
      const check = resolveLocalDistPath(distDir, expectedBase, url);
      if (!check.ok) {
        violations.push({ rule: 'manifest-invalid', file: MANIFEST_FILE, message: check.message });
      }
    }
    checkManifestIcons(rec?.icons, distDir, expectedBase, violations);
  }
}

export function auditManifest(distDir: string, expectedBase: string): AuditViolation[] {
  const manifestPath = join(distDir, MANIFEST_FILE);
  if (!isRegularFile(manifestPath)) {
    return [{ rule: 'manifest-invalid', file: MANIFEST_FILE, message: 'Missing dist/manifest.webmanifest' }];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return [{ rule: 'manifest-invalid', file: MANIFEST_FILE, message: `Invalid JSON: ${detail}` }];
  }
  const data = asRecord(parsed);
  if (!data) {
    return [{ rule: 'manifest-invalid', file: MANIFEST_FILE, message: 'Manifest root must be a JSON object' }];
  }
  const violations: AuditViolation[] = [];
  if (data.scope !== expectedBase) {
    violations.push({
      rule: 'manifest-invalid',
      file: MANIFEST_FILE,
      message: `Manifest scope "${String(data.scope)}" !== expected "${expectedBase}"`,
    });
  }
  if (typeof data.start_url !== 'string' || !data.start_url.startsWith(expectedBase)) {
    violations.push({
      rule: 'manifest-invalid',
      file: MANIFEST_FILE,
      message: `Manifest start_url "${String(data.start_url)}" must start with "${expectedBase}"`,
    });
  }
  auditManifestShortcuts(data.shortcuts, distDir, expectedBase, violations);
  checkManifestIcons(data.icons, distDir, expectedBase, violations);
  return violations;
}

export function auditServiceWorker(
  distDir: string,
  expectedBase: string,
  storagePrefix: string,
): AuditViolation[] {
  const swPath = join(distDir, SW_FILE);
  if (!isRegularFile(swPath)) {
    return [{ rule: 'sw-invalid', file: SW_FILE, message: 'Missing dist/sw.js' }];
  }
  const source = readFileSync(swPath, 'utf8');
  const violations: AuditViolation[] = [];
  const trimmed = source.trimEnd();
  const lineCount = trimmed.length === 0 ? 0 : trimmed.split(/\r?\n/).length;
  if (lineCount >= 100) {
    violations.push({
      rule: 'sw-invalid',
      file: SW_FILE,
      message: `sw.js has ${lineCount} lines (must be < 100 lines)`,
    });
  }
  const baseMatch = /\bBASE\s*=\s*(['"])([^'"]+)\1/.exec(source);
  if (!baseMatch || baseMatch[2] !== expectedBase) {
    violations.push({
      rule: 'sw-invalid',
      file: SW_FILE,
      message: `sw.js BASE mismatch: expected "${expectedBase}", found "${baseMatch?.[2] ?? 'none'}"`,
    });
  }
  const expectedCachePrefix = `${storagePrefix}:pwa-`;
  if (!source.includes(expectedCachePrefix)) {
    violations.push({
      rule: 'sw-invalid',
      file: SW_FILE,
      message: `sw.js missing cache prefix "${expectedCachePrefix}"`,
    });
  }
  return violations;
}
