import { join } from 'node:path';
import type { AppEntity, AppRegistryEntry, CrossRegistryCheck, Denylist, RepoLockEntry } from '@reldock/schema';
import { matchReleaseAssets, type MatchReleaseResult } from '@reldock/matcher';
import { fetchFlathubVerification } from './cross-registry-fetch.js';
import { verifyCrossRegistry } from './cross-registry-verify.js';
import { DenylistBlockedError, checkGitHubRepoDenylist, checkRegistryEntryDenylist } from './denylist-gate.js';
import {
  buildFailClosedFrozenEntity,
  buildFreshEntity,
  buildFrozenEntity,
  findPrimaryDigest,
} from './entity-builder.js';
import {
  checkArtifactAttestation,
  fetchGitHubRepo,
  fetchLatestRelease,
  type GitHubClientOptions,
} from './github-client.js';
import { syncResolvedAppIcon } from './icon-sources.js';
import { evaluateSentinel } from './sentinel.js';
import { computeTrustSignals } from './trust.js';
import type {
  CrossRegistryIndex,
  FetchLike,
  GitHubReleaseData,
  GitHubRepoMetadata,
  IconResult,
  SentinelResult,
  SyncAppResult,
} from './types.js';

export interface SyncSingleAppContext {
  rootDir: string;
  denylist: Denylist;
  crossRegistryIndex: CrossRegistryIndex;
  previousLock?: RepoLockEntry;
  previousEntity?: AppEntity;
  githubOpts: GitHubClientOptions;
  fetchImpl?: FetchLike;
  skipIcons?: boolean;
  skipAttestations?: boolean;
  skipFlathubVerify?: boolean;
  syncedAt: string;
}

interface BuildSyncOutcomeInput {
  entry: AppRegistryEntry;
  repoMeta: GitHubRepoMetadata;
  release: GitHubReleaseData;
  matchResult: MatchReleaseResult;
  crossRegistry: CrossRegistryCheck[];
  sentinel: SentinelResult;
  warnings: string[];
  ctx: SyncSingleAppContext;
}

function clearConsecutiveFailures(lock: RepoLockEntry): RepoLockEntry {
  if (lock.consecutive_failures === undefined) return lock;
  const { consecutive_failures: _cleared, ...rest } = lock;
  return rest;
}

async function resolveAuxiliarySignals(
  entry: AppRegistryEntry,
  repoMeta: GitHubRepoMetadata,
  primaryDigest: string | null,
  ctx: SyncSingleAppContext,
): Promise<{ hasAttestation: boolean; flathubVerified: boolean; icon: IconResult }> {
  const iconsDir = join(ctx.rootDir, 'apps', 'web', 'public', 'icons');
  const flathubId = entry.ecosystems?.flathub;
  const [hasAttestation, flathubVerified, icon] = await Promise.all([
    ctx.skipAttestations
      ? Promise.resolve(false)
      : checkArtifactAttestation(entry.repo, primaryDigest, ctx.githubOpts),
    ctx.skipFlathubVerify || !flathubId
      ? Promise.resolve(false)
      : fetchFlathubVerification(flathubId, ctx.fetchImpl),
    syncResolvedAppIcon({ entry, repoMeta }, iconsDir, {
      fetchImpl: ctx.fetchImpl,
      skipFetch: ctx.skipIcons,
    }),
  ]);
  return { hasAttestation, flathubVerified, icon };
}

async function buildFrozenSyncResult(input: BuildSyncOutcomeInput): Promise<SyncAppResult> {
  const { entry, repoMeta, release, matchResult, crossRegistry, sentinel, warnings, ctx } = input;
  const iconsDir = join(ctx.rootDir, 'apps', 'web', 'public', 'icons');
  // Never fetch external avatars/icons when sentinel freezes; always emit local fallback WebP.
  const icon = await syncResolvedAppIcon({ entry, repoMeta }, iconsDir, { skipFetch: true });
  warnings.push(`${entry.id}: FROZEN (${sentinel.reasons.join('; ')})`);

  const safePrev =
    ctx.previousEntity && !ctx.previousEntity.trust.frozen ? ctx.previousEntity : undefined;
  const trust = computeTrustSignals({
    repoPinned: true,
    hasDigest: safePrev ? safePrev.trust.hasDigest : false,
    immutableRelease: safePrev ? safePrev.trust.immutableRelease : false,
    hasAttestation: safePrev ? safePrev.trust.hasAttestation : false,
    flathubVerified: safePrev ? safePrev.trust.flathubVerified : false,
    fdroidListed: Boolean(entry.ecosystems?.fdroid),
    crossRegistry,
    frozen: true,
    freezeReasons: sentinel.reasons,
  });
  const entity = safePrev
    ? buildFrozenEntity(safePrev, entry, trust, ctx.syncedAt, icon.iconPath)
    : buildFailClosedFrozenEntity({
        entry,
        repoMeta,
        pinnedLock: sentinel.nextLockEntry,
        trust,
        icon,
        syncedAt: ctx.syncedAt,
      });

  return {
    entity,
    lockEntry: sentinel.nextLockEntry,
    icon,
    unusedOverrides: matchResult.unmatchedOverrides,
    warnings,
    rawAssetCount: release.assets.length,
  };
}

async function buildHealthySyncResult(input: BuildSyncOutcomeInput): Promise<SyncAppResult> {
  const { entry, repoMeta, release, matchResult, crossRegistry, sentinel, warnings, ctx } = input;
  const primaryDigest = findPrimaryDigest(matchResult.matched);
  const { hasAttestation, flathubVerified, icon } = await resolveAuxiliarySignals(
    entry,
    repoMeta,
    primaryDigest,
    ctx,
  );
  if (icon.warnings) warnings.push(...icon.warnings.map((warn) => `${entry.id}: ${warn}`));
  const trust = computeTrustSignals({
    repoPinned: true,
    hasDigest: primaryDigest !== null,
    immutableRelease: release.immutable,
    hasAttestation,
    flathubVerified,
    fdroidListed: Boolean(entry.ecosystems?.fdroid),
    crossRegistry,
    frozen: false,
    freezeReasons: [],
  });
  const entity = buildFreshEntity({
    entry,
    repoMeta,
    release,
    matched: matchResult.matched,
    groups: matchResult.groups,
    trust,
    icon,
    syncedAt: ctx.syncedAt,
  });
  return {
    entity,
    lockEntry: clearConsecutiveFailures(sentinel.nextLockEntry),
    icon,
    unusedOverrides: matchResult.unmatchedOverrides,
    warnings,
    rawAssetCount: release.assets.length,
  };
}

export async function syncSingleApp(
  entry: AppRegistryEntry,
  ctx: SyncSingleAppContext,
): Promise<SyncAppResult> {
  const preHit = checkRegistryEntryDenylist(entry, ctx.denylist);
  if (preHit) throw new DenylistBlockedError([preHit]);

  const [repoMeta, release] = await Promise.all([
    fetchGitHubRepo(entry.repo, ctx.githubOpts),
    fetchLatestRelease(entry.repo, ctx.githubOpts),
  ]);

  const postHit = checkGitHubRepoDenylist(entry, repoMeta, ctx.denylist);
  if (postHit) throw new DenylistBlockedError([postHit]);

  const matchResult = matchReleaseAssets(release.assets, { assetOverrides: entry.assetOverrides });
  const warnings = matchResult.warnings.map((warn) => `${entry.id}: ${warn}`);
  if (repoMeta.archived) {
    warnings.push(`${entry.id}: upstream repository ${repoMeta.fullName} is archived`);
  }

  // Run cross-registry verification and sentinel BEFORE any external icon/avatar fetches.
  const crossRegistry = verifyCrossRegistry(
    entry,
    release.tag,
    release.assets,
    ctx.crossRegistryIndex,
    ctx.syncedAt,
    matchResult.matched,
  );
  const sentinel = evaluateSentinel({
    entry,
    previousLock: ctx.previousLock,
    repoMeta,
    release,
    matchedAssets: matchResult.matched,
    assetGroups: matchResult.groups,
    crossRegistryChecks: crossRegistry,
    syncedAt: ctx.syncedAt,
  });

  const outcome = { entry, repoMeta, release, matchResult, crossRegistry, sentinel, warnings, ctx };
  return sentinel.frozen ? buildFrozenSyncResult(outcome) : buildHealthySyncResult(outcome);
}
