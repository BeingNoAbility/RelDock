import type { AppRegistryEntry, LicenseInfo } from '@reldock/schema';

const OSI_APPROVED_SPDX = new Set([
  '0BSD',
  'AFL-3.0',
  'AGPL-3.0',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
  'Apache-2.0',
  'Artistic-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSL-1.0',
  'CDDL-1.0',
  'EPL-1.0',
  'EPL-2.0',
  'EUPL-1.2',
  'GPL-2.0',
  'GPL-2.0-only',
  'GPL-2.0-or-later',
  'GPL-3.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'LGPL-2.1',
  'LGPL-2.1-only',
  'LGPL-2.1-or-later',
  'LGPL-3.0',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'MS-PL',
  'NCSA',
  'PostgreSQL',
  'Python-2.0',
  'Unlicense',
  'Zlib',
]);

export function isOsiApprovedSpdx(spdxId: string): boolean {
  const trimmed = spdxId.trim();
  if (!trimmed || trimmed === 'NOASSERTION' || trimmed === 'NONE') {
    return false;
  }
  if (OSI_APPROVED_SPDX.has(trimmed)) {
    return true;
  }
  const tokens = trimmed
    .replace(/[()]/g, ' ')
    .split(/\s+(?:OR|AND)\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length <= 1) {
    return false;
  }
  return tokens.every((token) => OSI_APPROVED_SPDX.has(token));
}

export function resolveLicenseInfo(
  entry: AppRegistryEntry,
  githubSpdxId: string | null | undefined,
): LicenseInfo {
  const override = entry.licenseOverride?.trim() || undefined;
  const gh = githubSpdxId?.trim();
  const validGh = gh && gh !== 'NOASSERTION' && gh !== 'NONE' ? gh : undefined;
  const fallback = entry.license?.trim() || undefined;
  const spdxId = override ?? validGh ?? fallback ?? 'NOASSERTION';
  return {
    spdxId,
    osiApproved: isOsiApprovedSpdx(spdxId),
  };
}
