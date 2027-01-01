import { extractMetaContent, parseCspDirectives, scanHtmlTags } from './web-audit-tokenizer.js';
import { resolveLocalDistPath, type AuditViolation, type HtmlTagToken } from './web-audit-types.js';

const LAUNCHER_SCHEMES = ['unigetui:', 'githubstore:', 'obtainium:', 'appstream:'];
const IGNORED_URL_SCHEMES = ['https://', 'http://', 'mailto:', ...LAUNCHER_SCHEMES, 'tel:', 'blob:'];

function auditCsp(
  relPath: string,
  cspContent: string | null,
  isRootRedirect: boolean,
  violations: AuditViolation[],
): void {
  if (!cspContent || cspContent.trim().length === 0) {
    violations.push({ rule: 'csp-missing', file: relPath, message: 'Missing <meta http-equiv="Content-Security-Policy">' });
    return;
  }
  if (/unsafe-inline|unsafe-eval/i.test(cspContent)) {
    violations.push({ rule: 'csp-unsafe', file: relPath, message: 'CSP contains forbidden unsafe-inline or unsafe-eval token' });
  }
  const directives = parseCspDirectives(cspContent);
  const required = isRootRedirect
    ? ['script-src', 'style-src', 'connect-src']
    : ['worker-src', 'script-src', 'style-src', 'connect-src'];
  for (const name of required) {
    if (!directives.get(name)?.includes("'self'")) {
      violations.push({ rule: 'csp-directive', file: relPath, message: `CSP missing required "${name} 'self'" directive` });
    }
  }
}

function auditUrl(
  relPath: string,
  rawUrl: string,
  expectedBase: string,
  distDir: string,
  allowDataUri: boolean,
  violations: AuditViolation[],
): void {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('#')) {
    return;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:')) {
    violations.push({
      rule: 'unsafe-url',
      file: relPath,
      message: `Disallowed javascript: URL "${trimmed}"`,
    });
    return;
  }
  if (lower.startsWith('data:')) {
    if (!allowDataUri) {
      violations.push({
        rule: 'unsafe-url',
        file: relPath,
        message: `Disallowed data: URL "${trimmed}" outside <img src>`,
      });
    }
    return;
  }
  if (IGNORED_URL_SCHEMES.some((scheme) => lower.startsWith(scheme))) {
    return;
  }
  if (trimmed.startsWith('/')) {
    const check = resolveLocalDistPath(distDir, expectedBase, trimmed);
    if (!check.ok) {
      violations.push({ rule: check.rule, file: relPath, message: check.message });
    }
  }
}

function auditOpenTag(
  relPath: string,
  token: HtmlTagToken,
  expectedBase: string,
  distDir: string,
  violations: AuditViolation[],
): void {
  if (token.name === 'script') {
    const src = (token.attrs.get('src') ?? '').trim();
    const body = (token.body ?? '').trim();
    if (!src || body.length > 0) {
      violations.push({
        rule: 'inline-script',
        file: relPath,
        message: 'Inline <script> detected (must have src attribute and empty body)',
      });
    }
  } else if (token.name === 'style') {
    violations.push({
      rule: 'inline-style-tag',
      file: relPath,
      message: 'Inline <style> tag is forbidden',
    });
  }
  if (token.attrs.has('style')) {
    violations.push({
      rule: 'inline-style-attr',
      file: relPath,
      message: `Inline style= attribute forbidden on <${token.name}>`,
    });
  }
  for (const attr of ['href', 'src'] as const) {
    const value = token.attrs.get(attr);
    if (value !== undefined) {
      const allowDataUri = token.name === 'img' && attr === 'src';
      auditUrl(relPath, value, expectedBase, distDir, allowDataUri, violations);
    }
  }
}

function auditPageMeta(
  relPath: string,
  tokens: readonly HtmlTagToken[],
  refreshContent: string | null,
  expectedBase: string,
  distDir: string,
  violations: AuditViolation[],
): void {
  const isRootRedirect = relPath === 'index.html' && refreshContent !== null;
  if (refreshContent) {
    const refreshUrl = /url\s*=\s*['"]?([^;\s'"]+)/i.exec(refreshContent)?.[1];
    if (refreshUrl) {
      auditUrl(relPath, refreshUrl, expectedBase, distDir, false, violations);
    }
  }
  auditCsp(
    relPath,
    extractMetaContent(tokens, 'http-equiv', 'content-security-policy'),
    isRootRedirect,
    violations,
  );
  if (!isRootRedirect) {
    const baseMeta = extractMetaContent(tokens, 'name', 'reldock-base');
    if (baseMeta !== expectedBase) {
      violations.push({
        rule: 'base-meta',
        file: relPath,
        message: `<meta name="reldock-base"> is "${baseMeta ?? 'missing'}", expected "${expectedBase}"`,
      });
    }
  }
}

function isFrozenLeakHref(rawHref: string): boolean {
  const lower = rawHref.trim().toLowerCase();
  return (
    lower.includes('/releases/download/') ||
    LAUNCHER_SCHEMES.some((scheme) => lower.startsWith(scheme))
  );
}

function auditFrozenPageLinks(
  relPath: string,
  tokens: readonly HtmlTagToken[],
  violations: AuditViolation[],
): void {
  if (!tokens.some((t) => t.kind === 'open' && t.attrs.get('data-app-frozen') === '1')) {
    return;
  }
  for (const token of tokens) {
    if (token.kind !== 'open' || token.name !== 'a') continue;
    const href = token.attrs.get('href');
    if (href && isFrozenLeakHref(href)) {
      violations.push({
        rule: 'frozen-download-leak',
        file: relPath,
        message: `Frozen page leaks download or launcher link "${href.trim()}"`,
      });
    }
  }
}

export function auditHtmlPage(
  relPath: string,
  html: string,
  expectedBase: string,
  distDir: string,
): { violations: AuditViolation[]; tokens: HtmlTagToken[] } {
  const tokens = scanHtmlTags(html);
  const violations: AuditViolation[] = [];
  let anchorDepth = 0;

  for (const token of tokens) {
    if (token.kind === 'close') {
      if (token.name === 'a' && anchorDepth > 0) {
        anchorDepth -= 1;
      }
      continue;
    }
    if (token.name === 'a' && !token.selfClosing) {
      if (anchorDepth > 0) {
        violations.push({ rule: 'nested-anchor', file: relPath, message: 'Nested <a> tag detected' });
      }
      anchorDepth += 1;
    }
    auditOpenTag(relPath, token, expectedBase, distDir, violations);
  }

  auditFrozenPageLinks(relPath, tokens, violations);
  const refreshContent = extractMetaContent(tokens, 'http-equiv', 'refresh');
  auditPageMeta(relPath, tokens, refreshContent, expectedBase, distDir, violations);
  return { violations, tokens };
}
