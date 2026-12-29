import {
  RepoLockEntrySchema,
  type CrossRegistryCheck,
  type RepoLockEntry,
} from '@reldock/schema';
import {
  buildAssetDigestMap,
  buildAssetSizeMap,
  isLockEntrySubstantivelyEqual,
} from './lock-state.js';
import type { GitHubReleaseData, GitHubRepoMetadata, SentinelInput, SentinelResult } from './types.js';
import { compareVersions } from './version.js';

export const DEFAULT_MAX_SIZE_INCREASE_RATIO = 3.0;
export const DEFAULT_MIN_BASELINE_BYTES = 100_000;

export { buildAssetDigestMap, buildAssetSizeMap };

const ARCHIVE_PASSWORD_TEXT_RULES: readonly RegExp[] = [
  /(?:zip|rar|7z|archive|extract(?:ion)?|unpack)\s*(?:password|passcode|pwd)\s*(?:is|:|=)/i,
  /(?:password|passcode|pwd)\s*(?:for|to)\s*(?:the\s+)?(?:zip|rar|7z|archive|extract|unzip)/i,
  /password[-_ ]protected\s+(?:zip|rar|7z|archive)\b/i,
  /encrypted\s+(?:zip|rar|7z|archive)\b/i,
  /(?:解压密码|压缩包密码|提取密码|解压缩密码)/,
];

const ARCHIVE_PASSWORD_ASSET_RULES: readonly RegExp[] = [
  /(?:^|[-_.])(?:pw|pwd|pass(?:word)?)[-_]?[0-9a-z]{2,16}\.(?:zip|7z|rar)$/i,
  /encrypted[-_.]?(?:archive|release|bundle)\.(?:zip|7z|rar)$/i,
];

export function detectEncryptedArchiveHint(
  releaseName: string,
  releaseBody: string,
  assetNames: readonly string[],
): string | null {
  const text = `${releaseName}\n${releaseBody}`;
  for (const rule of ARCHIVE_PASSWORD_TEXT_RULES) {
    const match = rule.exec(text);
    if (match?.[0]) return `encrypted-archive-hint:${match[0].slice(0, 48)}`;
  }
  for (const assetName of assetNames) {
    for (const rule of ARCHIVE_PASSWORD_ASSET_RULES) {
      if (rule.test(assetName)) return `encrypted-archive-asset:${assetName}`;
    }
  }
  return null;
}

function checkIdentityChanges(
  prev: RepoLockEntry,
  repoMeta: GitHubRepoMetadata,
  reasons: string[],
): void {
  if (prev.repository_id !== repoMeta.id) {
    reasons.push(`repository-id-changed:${prev.repository_id}->${repoMeta.id}`);
  }
  if (prev.owner_id !== repoMeta.ownerId) {
    reasons.push(`owner-id-changed:${prev.owner_id}->${repoMeta.ownerId}`);
  }
  if (prev.repo.toLowerCase() !== repoMeta.fullName.toLowerCase()) {
    reasons.push(`repo-renamed:${prev.repo}->${repoMeta.fullName}`);
  }
}

function checkReleaseAnomalies(
  prev: RepoLockEntry,
  release: GitHubReleaseData,
  currentDigests: Readonly<Record<string, string>>,
  reasons: string[],
): void {
  if (prev.last_tag === release.tag) {
    for (const [name, prevDigest] of Object.entries(prev.asset_digests)) {
      const nextDigest = currentDigests[name];
      if (nextDigest && nextDigest !== prevDigest) {
        reasons.push(`same-tag-digest-mutated:${name}`);
      }
    }
    return;
  }
  const cmp = compareVersions(release.tag, prev.last_tag);
  if (cmp !== null && cmp < 0) {
    reasons.push(`version-regression:${prev.last_tag}->${release.tag}`);
    return;
  }
  if (cmp === null) {
    const prevTs = Date.parse(prev.last_published_at);
    const nextTs = Date.parse(release.publishedAt);
    if (!Number.isNaN(prevTs) && !Number.isNaN(nextTs) && nextTs < prevTs) {
      reasons.push(`release-timestamp-regression:${prev.last_tag}->${release.tag}`);
    }
  }
}

function checkSizeJumps(
  prevSizes: Readonly<Record<string, number>>,
  nextSizes: Readonly<Record<string, number>>,
  maxRatio: number,
  minBaseline: number,
  reasons: string[],
): void {
  for (const [key, prevSize] of Object.entries(prevSizes)) {
    if (prevSize < minBaseline) continue;
    const nextSize = nextSizes[key];
    if (nextSize === undefined) continue;
    const increaseRatio = (nextSize - prevSize) / prevSize;
    if (increaseRatio > maxRatio) {
      reasons.push(`core-size-jump:${key}(+${Math.round(increaseRatio * 100)}%)`);
    }
  }
}

function checkCrossRegistryMismatches(
  checks: readonly CrossRegistryCheck[],
  reasons: string[],
): void {
  for (const check of checks) {
    if (check.status === 'mismatch') {
      reasons.push(`cross-registry-hash-mismatch:${check.source}`);
    }
  }
}

function resolveNextLockEntry(
  prev: RepoLockEntry | undefined,
  candidate: RepoLockEntry,
): RepoLockEntry {
  if (prev && isLockEntrySubstantivelyEqual(prev, candidate)) {
    return RepoLockEntrySchema.parse({ ...candidate, locked_at: prev.locked_at });
  }
  return RepoLockEntrySchema.parse(candidate);
}

export function evaluateSentinel(input: SentinelInput): SentinelResult {
  const reasons: string[] = [];
  const currentDigests = buildAssetDigestMap(input.matchedAssets);
  const currentSizes = buildAssetSizeMap(input.assetGroups, input.matchedAssets);
  const maxRatio = input.maxSizeIncreaseRatio ?? DEFAULT_MAX_SIZE_INCREASE_RATIO;
  const minBaseline = input.minBaselineBytes ?? DEFAULT_MIN_BASELINE_BYTES;

  if (input.previousLock) {
    checkIdentityChanges(input.previousLock, input.repoMeta, reasons);
    checkReleaseAnomalies(input.previousLock, input.release, currentDigests, reasons);
    checkSizeJumps(input.previousLock.asset_sizes, currentSizes, maxRatio, minBaseline, reasons);
  }

  const archiveHint = detectEncryptedArchiveHint(
    input.release.name,
    input.release.body,
    input.release.assets.map((a) => a.name),
  );
  if (archiveHint) reasons.push(archiveHint);

  checkCrossRegistryMismatches(input.crossRegistryChecks, reasons);

  const frozen = reasons.length > 0;
  const candidate: RepoLockEntry =
    frozen && input.previousLock
      ? {
          ...input.previousLock,
          frozen: true,
          freeze_reasons: reasons,
          locked_at: input.syncedAt,
        }
      : {
          repository_id: input.repoMeta.id,
          owner_id: input.repoMeta.ownerId,
          repo: input.repoMeta.fullName,
          last_tag: input.release.tag,
          last_published_at: input.release.publishedAt,
          asset_digests: currentDigests,
          asset_sizes: currentSizes,
          frozen,
          freeze_reasons: reasons,
          locked_at: input.syncedAt,
        };

  return {
    frozen,
    reasons,
    nextLockEntry: resolveNextLockEntry(input.previousLock, candidate),
  };
}
