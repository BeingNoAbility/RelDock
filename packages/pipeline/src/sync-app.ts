import { join } from 'node:path';
import type {
  AppEntity,
  AppRegistryEntry,
  Denylist,
  RepoLockEntry,
} from '@reldock/schema';
import { matchReleaseAssets, type MatchReleaseResult } from '@reldock/matcher';
import { fetchFlathubVerification } from './cross-registry-fetch.js';
import { verifyCrossRegistry } from './cross-registry-verify.js';
import {
  DenylistBlockedError,
  checkGitHubRepoDenylist,
  checkRegistryEntryDenylist,
} from './denylist-gate.js';
import {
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

function buildEntityFromSentinel(params: {
  frozen: boolean;
  entry: AppRegistryEntry;
  repoMeta: GitHubRepoMetadata;
  release: GitHubReleaseData;
  matchResult: MatchReleaseResult;
  trust: AppEntity['trust'];
  icon: IconResult;
  ctx: SyncSingleAppContext;
}): AppEntity {
  const { frozen, entry, repoMeta, release, matchResult, trust, icon, ctx } = params;
  if (frozen && ctx.previousEntity) {
    return buildFrozenEntity(ctx.previousEntity, entry, trust, ctx.syncedAt);
  }
  return buildFreshEntity({
    entry,
    repoMeta,
    release,
    matched: matchResult.matched,
    groups: matchResult.groups,
    trust,
    icon,
    syncedAt: ctx.syncedAt,
  });
}

interface FinalizeAppInput {
  entry: AppRegistryEntry;
  repoMeta: GitHubRepoMetadata;
  release: GitHubReleaseData;
  matchResult: MatchReleaseResult;
  primaryDigest: string | null;
  hasAttestation: boolean;
  flathubVerified: boolean;
  icon: IconResult;
  warnings: string[];
  ctx: SyncSingleAppContext;
}

function finalizeAppSync(params: FinalizeAppInput): SyncAppResult {
  const { entry, repoMeta, release, matchResult, primaryDigest, icon, warnings, ctx } = params;
  const crossRegistry = verifyCrossRegistry(
    entry,
    release.tag,
    release.assets,
    ctx.crossRegistryIndex,
    ctx.syncedAt,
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
  if (sentinel.frozen) warnings.push(`${entry.id}: FROZEN (${sentinel.reasons.join('; ')})`);
  const trust = computeTrustSignals({
    repoPinned: true,
    hasDigest: primaryDigest !== null,
    immutableRelease: release.immutable,
    hasAttestation: params.hasAttestation,
    flathubVerified: params.flathubVerified,
    fdroidListed: Boolean(entry.ecosystems?.fdroid),
    crossRegistry,
    frozen: sentinel.frozen,
    freezeReasons: sentinel.reasons,
  });
  const entity = buildEntityFromSentinel({
    frozen: sentinel.frozen,
    entry,
    repoMeta,
    release,
    matchResult,
    trust,
    icon,
    ctx,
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

  const primaryDigest = findPrimaryDigest(matchResult.matched);
  const { hasAttestation, flathubVerified, icon } = await resolveAuxiliarySignals(
    entry,
    repoMeta,
    primaryDigest,
    ctx,
  );
  if (icon.warnings) {
    warnings.push(...icon.warnings.map((warn) => `${entry.id}: ${warn}`));
  }

  return finalizeAppSync({
    entry,
    repoMeta,
    release,
    matchResult,
    primaryDigest,
    hasAttestation,
    flathubVerified,
    icon,
    warnings,
    ctx,
  });
}
