import type { PlatformOs } from '@reldock/schema';

const UNSAFE_URL_CHARS = /[\s"'`\\;$|&<>]/;
const SAFE_FILENAME_CHARS = /[^A-Za-z0-9._-]/g;

export function normalizeMirrorPrefix(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_URL_CHARS.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  } catch {
    return null;
  }
}

export function buildMirroredDownloadUrl(prefix: string, originalUrl: string): string | null {
  const safePrefix = normalizeMirrorPrefix(prefix);
  if (!safePrefix || UNSAFE_URL_CHARS.test(originalUrl)) {
    return null;
  }
  return `${safePrefix}${originalUrl}`;
}

export function buildVerifiedMirrorCommand(params: {
  os: PlatformOs;
  mirrorPrefix: string;
  originalUrl: string;
  fileName: string;
  sha256: string;
}): string | null {
  if (params.os === 'android') {
    return null;
  }
  const mirroredUrl = buildMirroredDownloadUrl(params.mirrorPrefix, params.originalUrl);
  const hash = params.sha256.trim().toLowerCase();
  if (!mirroredUrl || !/^[a-f0-9]{64}$/.test(hash)) {
    return null;
  }
  const safeName = params.fileName.replace(SAFE_FILENAME_CHARS, '_');

  if (params.os === 'windows') {
    return [
      `$out = '${safeName}'`,
      `Invoke-WebRequest -Uri '${mirroredUrl}' -OutFile $out`,
      `$actual = (Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash.ToLower()`,
      `if ($actual -ne '${hash}') { Remove-Item -LiteralPath $out -Force; throw 'SHA-256 mismatch!' }`,
      `Write-Output ('SHA-256 verified: ' + $out)`,
    ].join('\n');
  }

  if (params.os === 'macos') {
    return [
      `curl -fL -o '${safeName}' -- '${mirroredUrl}'`,
      `printf '%s  %s\\n' '${hash}' '${safeName}' | shasum -a 256 -c - || { rm -f -- '${safeName}'; exit 1; }`,
    ].join(' && \\\n');
  }

  return [
    `curl -fL -o '${safeName}' -- '${mirroredUrl}'`,
    `printf '%s  %s\\n' '${hash}' '${safeName}' | sha256sum -c - || { rm -f -- '${safeName}'; exit 1; }`,
  ].join(' && \\\n');
}
