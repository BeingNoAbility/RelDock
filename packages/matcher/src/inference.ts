import type {
  PlatformArch,
  PlatformOs,
  RawReleaseAsset,
} from '@reldock/schema';
import type { AssetClassification } from './classify.js';

export interface Candidate {
  asset: RawReleaseAsset;
  classification: AssetClassification;
  inferredArch: boolean;
}

interface ExplicitArchIndex {
  hasExplicitNative(os: PlatformOs, arch: PlatformArch): boolean;
  hasAnyExplicitNative(os: PlatformOs): boolean;
}

export const ARCHIVE_FORMATS = new Set([
  'zip',
  '7z',
  'tar.gz',
  'tar.xz',
  'tar.bz2',
  'tar.zst',
  'txz',
]);

const LINUX_IMPLIED_TARBALLS = new Set(['txz', 'tar.zst']);

function isNativeFormat(format: string): boolean {
  return format !== 'other' && !ARCHIVE_FORMATS.has(format);
}

function buildExplicitArchIndex(candidates: readonly Candidate[]): ExplicitArchIndex {
  const nativeOs = new Set<PlatformOs>();
  const nativeTarget = new Set<string>();
  for (const c of candidates) {
    if (c.classification.os && c.classification.explicitArch && isNativeFormat(c.classification.format)) {
      nativeOs.add(c.classification.os);
      nativeTarget.add(`${c.classification.os}:${c.classification.arch}`);
    }
  }
  return {
    hasExplicitNative: (os, arch) => nativeTarget.has(`${os}:${arch}`),
    hasAnyExplicitNative: (os) => nativeOs.has(os),
  };
}

function inferMacosArch(format: string, index: ExplicitArchIndex): PlatformArch | null {
  if (format !== 'dmg' && format !== 'pkg') {
    return null;
  }
  if (index.hasExplicitNative('macos', 'arm64') && !index.hasExplicitNative('macos', 'x64')) {
    return 'x64';
  }
  return index.hasAnyExplicitNative('macos') ? null : 'universal';
}

function inferCandidateArch(c: Candidate, index: ExplicitArchIndex): PlatformArch | null {
  const { os, format } = c.classification;
  if (!os) {
    return null;
  }
  if (os === 'android') {
    return format === 'apk' && !index.hasExplicitNative('android', 'universal')
      ? 'universal'
      : null;
  }
  if (os === 'macos') {
    return inferMacosArch(format, index);
  }
  return isNativeFormat(format) && !index.hasExplicitNative(os, 'x64') ? 'x64' : null;
}

export function inferMissingArches(candidates: Candidate[]): void {
  const index = buildExplicitArchIndex(candidates);
  for (const c of candidates) {
    if (c.classification.explicitArch) {
      continue;
    }
    const inferred = inferCandidateArch(c, index);
    if (inferred) {
      c.classification.arch = inferred;
      c.inferredArch = true;
    }
  }
}

export function buildNativeTargetSet(candidates: readonly Candidate[]): Set<string> {
  const nativeTargets = new Set<string>();
  for (const c of candidates) {
    if (c.classification.os && isNativeFormat(c.classification.format)) {
      nativeTargets.add(`${c.classification.os}:${c.classification.arch}`);
    }
  }
  return nativeTargets;
}

function hasCoveringNativeTarget(
  os: PlatformOs,
  arch: PlatformArch,
  nativeTargets: ReadonlySet<string>,
): boolean {
  if (nativeTargets.has(`${os}:${arch}`) || nativeTargets.has(`${os}:universal`)) {
    return true;
  }
  if (arch !== 'universal') {
    return false;
  }
  const prefix = `${os}:`;
  for (const target of nativeTargets) {
    if (target.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

export function isSoleArchive(c: Candidate, nativeTargets: ReadonlySet<string>): boolean {
  const { format, explicitOs, explicitArch, os, arch } = c.classification;
  if (!ARCHIVE_FORMATS.has(format) || !explicitArch || !os) {
    return false;
  }
  const hasLinuxImplied = os === 'linux' && LINUX_IMPLIED_TARBALLS.has(format);
  if (!explicitOs && !hasLinuxImplied) {
    return false;
  }
  return !hasCoveringNativeTarget(os, arch, nativeTargets);
}
