import type {
  AssetOverrides,
  PlatformArch,
  PlatformOs,
  RawReleaseAsset,
} from '@reldock/schema';
import { classifyAsset } from './classify.js';

export interface OverrideHit {
  os: PlatformOs;
  arch: PlatformArch;
  key: string;
  pattern: string;
}

interface CompiledOverride {
  key: string;
  os: PlatformOs;
  arch: PlatformArch | null;
  pattern: string;
  regex: RegExp;
  specificity: number;
}

const VALID_ARCHES = new Set<PlatformArch>(['arm64', 'x64', 'x86', 'armv7', 'universal']);

function parseOverrideKey(key: string): { os: PlatformOs; arch: PlatformArch | null } | null {
  const parts = key.split('-');
  const os = parts[0] as PlatformOs | undefined;
  if (!os || !['android', 'macos', 'windows', 'linux'].includes(os)) {
    return null;
  }
  const archPart = parts[1] as PlatformArch | undefined;
  if (archPart && VALID_ARCHES.has(archPart)) {
    return { os, arch: archPart };
  }
  return { os, arch: null };
}

export function compileOverrides(overrides?: AssetOverrides): CompiledOverride[] {
  if (!overrides) {
    return [];
  }
  const compiled: CompiledOverride[] = [];
  for (const [key, pattern] of Object.entries(overrides)) {
    if (!pattern) {
      continue;
    }
    const parsed = parseOverrideKey(key);
    if (!parsed) {
      continue;
    }
    compiled.push({
      key,
      os: parsed.os,
      arch: parsed.arch,
      pattern,
      regex: new RegExp(pattern, 'i'),
      specificity: parsed.arch ? 2 : 1,
    });
  }
  return compiled.sort((a, b) => b.specificity - a.specificity);
}

export function findOverrideHit(
  asset: RawReleaseAsset,
  compiled: readonly CompiledOverride[],
): OverrideHit | null {
  for (const entry of compiled) {
    if (!entry.regex.test(asset.name)) {
      continue;
    }
    const classified = classifyAsset(asset.name);
    const defaultArch: PlatformArch = entry.os === 'android' ? 'universal' : 'x64';
    const arch = entry.arch ?? (classified.explicitArch ? classified.arch : defaultArch);
    return {
      os: entry.os,
      arch,
      key: entry.key,
      pattern: entry.pattern,
    };
  }
  return null;
}
