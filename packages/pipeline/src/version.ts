export interface ParsedVersion {
  raw: string;
  core: number[];
  prerelease: string | null;
}

const VERSION_CORE_RE = /(\d+(?:\.\d+){1,3})(?:-([0-9a-zA-Z.-]+))?/;
const SINGLE_NUM_RE = /^v?(\d+)$/i;

function stripLeadingTagPrefix(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  const withoutBuild = commaIdx > 0 ? trimmed.slice(0, commaIdx) : trimmed;
  return withoutBuild.replace(/^[a-zA-Z][a-zA-Z0-9._-]*[-_/](?=v?\d)/, '');
}

export function normalizeVersionString(raw: string): string {
  const stripped = stripLeadingTagPrefix(raw);
  const match = VERSION_CORE_RE.exec(stripped);
  if (match?.[1]) {
    const core = match[1]
      .split('.')
      .map((part) => String(Number.parseInt(part, 10)))
      .join('.');
    const pre = match[2] ? `-${match[2].toLowerCase()}` : '';
    return `${core}${pre}`;
  }
  const single = SINGLE_NUM_RE.exec(stripped);
  if (single?.[1]) {
    return String(Number.parseInt(single[1], 10));
  }
  return stripped.replace(/^v(?=\d)/i, '').toLowerCase();
}

export function parseVersion(raw: string): ParsedVersion | null {
  const stripped = stripLeadingTagPrefix(raw);
  const match = VERSION_CORE_RE.exec(stripped);
  if (match?.[1]) {
    const core = match[1].split('.').map((p) => Number.parseInt(p, 10));
    return { raw, core, prerelease: match[2]?.toLowerCase() ?? null };
  }
  const single = SINGLE_NUM_RE.exec(stripped);
  if (single?.[1]) {
    return { raw, core: [Number.parseInt(single[1], 10)], prerelease: null };
  }
  return null;
}

function comparePrereleaseSegment(segA: string | undefined, segB: string | undefined): number {
  if (segA === undefined) {
    return -1;
  }
  if (segB === undefined) {
    return 1;
  }
  const isNumA = /^\d+$/.test(segA);
  const isNumB = /^\d+$/.test(segB);
  if (isNumA && isNumB) {
    const diff = Number.parseInt(segA, 10) - Number.parseInt(segB, 10);
    return diff === 0 ? 0 : diff > 0 ? 1 : -1;
  }
  if (segA === segB) {
    return 0;
  }
  return segA > segB ? 1 : -1;
}

function comparePrerelease(a: string | null, b: string | null): number {
  if (a === b) {
    return 0;
  }
  if (a === null) {
    return 1;
  }
  if (b === null) {
    return -1;
  }
  const partsA = a.split('.');
  const partsB = b.split('.');
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const cmp = comparePrereleaseSegment(partsA[i], partsB[i]);
    if (cmp !== 0) {
      return cmp;
    }
  }
  return 0;
}

/**
 * Compares version `a` against version `b`.
 * Returns 1 if a > b, -1 if a < b, 0 if equal, or null if non-comparable.
 */
export function compareVersions(a: string, b: string): number | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) {
    return null;
  }
  const len = Math.max(pa.core.length, pb.core.length);
  for (let i = 0; i < len; i += 1) {
    const na = pa.core[i] ?? 0;
    const nb = pb.core[i] ?? 0;
    if (na !== nb) {
      return na > nb ? 1 : -1;
    }
  }
  return comparePrerelease(pa.prerelease, pb.prerelease);
}

/**
 * Checks if a GitHub release tag and an upstream registry version represent the same release.
 */
export function versionsMatch(githubTag: string, upstreamVersion: string): boolean {
  const normGh = normalizeVersionString(githubTag);
  const normUp = normalizeVersionString(upstreamVersion);
  if (!normGh || !normUp) {
    return false;
  }
  if (normGh === normUp) {
    return true;
  }
  const cmp = compareVersions(githubTag, upstreamVersion);
  return cmp === 0;
}
