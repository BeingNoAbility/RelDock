import type { PlatformAssetGroup, ReleaseAssetMatch, RepoLockEntry } from '@reldock/schema';

function recordsEqual<T extends string | number>(
  a: Readonly<Record<string, T>>,
  b: Readonly<Record<string, T>>,
): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function buildAssetDigestMap(assets: readonly ReleaseAssetMatch[]): Record<string, string> {
  const digests: Record<string, string> = {};
  for (const asset of assets) {
    if (asset.digest) digests[asset.name] = asset.digest;
  }
  return digests;
}

export function buildAssetSizeMap(
  assetGroups: readonly PlatformAssetGroup[],
  assets: readonly ReleaseAssetMatch[],
): Record<string, number> {
  const sizes: Record<string, number> = {};
  for (const group of assetGroups) {
    if (group.recommended) sizes[`target:${group.os}:${group.arch}`] = group.recommended.size;
  }
  for (const asset of assets) {
    if (asset.recommended) sizes[asset.name] = asset.size;
  }
  return sizes;
}

export function isLockEntrySubstantivelyEqual(a: RepoLockEntry, b: RepoLockEntry): boolean {
  return (
    a.repository_id === b.repository_id &&
    a.owner_id === b.owner_id &&
    a.repo === b.repo &&
    a.last_tag === b.last_tag &&
    a.last_published_at === b.last_published_at &&
    a.frozen === b.frozen &&
    (a.consecutive_failures ?? 0) === (b.consecutive_failures ?? 0) &&
    arraysEqual(a.freeze_reasons, b.freeze_reasons) &&
    recordsEqual(a.asset_digests, b.asset_digests) &&
    recordsEqual(a.asset_sizes, b.asset_sizes)
  );
}

export function areLockMapsSubstantivelyEqual(
  prev: Readonly<Record<string, RepoLockEntry>>,
  next: Readonly<Record<string, RepoLockEntry>>,
): boolean {
  const prevKeys = Object.keys(prev);
  const nextKeys = Object.keys(next);
  if (prevKeys.length !== nextKeys.length) return false;
  for (const key of prevKeys) {
    const a = prev[key];
    const b = next[key];
    if (!a || !b || !isLockEntrySubstantivelyEqual(a, b)) return false;
  }
  return true;
}
