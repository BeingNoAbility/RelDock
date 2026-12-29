import type { ExportableApp } from './types.js';

const SHELL_METACHARS = /[;\r\n&|`$<>\\'"\t]/;

export const SAFE_BREW_CASK = /^[a-z0-9][a-z0-9@._+-]{0,119}$/;
export const SAFE_WINGET_ID = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,60}\.[A-Za-z0-9._+-]{1,60}$/;
export const SAFE_SCOOP_SPEC = /^(?:[a-z0-9][a-z0-9_-]{0,40}\/)?[a-z0-9][a-z0-9._+-]{0,80}$/i;
export const SAFE_FLATHUB_ID = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){2,}$/;
export const SAFE_ANDROID_PKG = /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/;
export const SAFE_REPO_SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function assertSafeId(value: string, pattern: RegExp, label: string): string {
  const trimmed = value.trim();
  if (!trimmed || SHELL_METACHARS.test(trimmed) || !pattern.test(trimmed)) {
    throw new Error(`Unsafe or invalid ${label}: "${value}"`);
  }
  return trimmed;
}

export function sanitizePlainLine(value: string, maxLen = 120): string {
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

export function resolveAppVersion(app: ExportableApp): string {
  const raw = app.latestTag ?? app.release?.tag ?? '';
  return sanitizePlainLine(raw.replace(/^v(?=\d)/i, ''), 64);
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    throw new Error(`Invalid site base URL: "${baseUrl}"`);
  }
  return trimmed;
}
