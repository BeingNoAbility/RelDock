import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

export interface FileLineAudit {
  file: string;
  totalLines: number;
  effectiveLines: number;
  softLimit: number;
  hardLimit: number;
  status: 'ok' | 'warn' | 'error';
}

const SKIP_DIRS = new Set(['node_modules', 'dist', '.astro', '.preview', 'coverage', '.git']);
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.mjs', '.astro']);

function isExemptPath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/');
  return (
    norm.endsWith('.test.ts') ||
    norm.endsWith('.spec.ts') ||
    norm.includes('/test/fixtures/') ||
    norm.includes('/__tests__/') ||
    norm.includes('/i18n/')
  );
}

export function countEffectiveSourceLines(content: string): number {
  const lines = content.split(/\r?\n/);
  let inBlockComment = false;
  let count = 0;

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (inBlockComment) {
      const endIdx = line.indexOf('*/');
      if (endIdx === -1) {
        continue;
      }
      line = line.slice(endIdx + 2).trim();
      inBlockComment = false;
    }
    if (line.startsWith('/*')) {
      const endIdx = line.indexOf('*/', 2);
      if (endIdx === -1) {
        inBlockComment = true;
        continue;
      }
      line = line.slice(endIdx + 2).trim();
    }
    if (line.length === 0 || line.startsWith('//') || line.startsWith('*')) {
      continue;
    }
    count += 1;
  }
  return count;
}

function collectFiles(dir: string, rootDir: string, out: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) {
      continue;
    }
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      collectFiles(full, rootDir, out);
    } else if (CODE_EXTENSIONS.has(extname(entry))) {
      const rel = relative(rootDir, full).replace(/\\/g, '/');
      if (!isExemptPath(rel)) {
        out.push(rel);
      }
    }
  }
}

export function auditRepositoryLines(rootDir: string): FileLineAudit[] {
  const files: string[] = [];
  collectFiles(rootDir, rootDir, files);
  files.sort();

  return files.map((relPath) => {
    const content = readFileSync(join(rootDir, relPath), 'utf8');
    const totalLines = content.split(/\r?\n/).length;
    const effectiveLines = countEffectiveSourceLines(content);
    const isAstro = relPath.endsWith('.astro');
    const softLimit = isAstro ? 250 : 200;
    const hardLimit = isAstro ? 400 : 350;
    const status =
      effectiveLines > hardLimit ? 'error' : effectiveLines > softLimit ? 'warn' : 'ok';
    return { file: relPath, totalLines, effectiveLines, softLimit, hardLimit, status };
  });
}
