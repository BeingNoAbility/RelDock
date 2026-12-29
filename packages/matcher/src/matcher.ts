import {
  extractSha256FromDigest,
  type AssetOverrides,
  type PlatformArch,
  type PlatformAssetGroup,
  type PlatformOs,
  type RawReleaseAsset,
  type ReleaseAssetMatch,
} from '@reldock/schema';
import { classifyAsset, type AssetClassification } from './classify.js';
import {
  buildNativeTargetSet,
  inferMissingArches,
  isSoleArchive,
  type Candidate,
} from './inference.js';
import { getDropReason } from './noise.js';
import { compileOverrides, findOverrideHit } from './overrides.js';
import { RECOMMENDATION_THRESHOLD, scoreClassifiedAsset } from './scoring.js';

export interface DroppedAsset {
  name: string;
  reason: string;
}

export interface MatchReleaseOptions {
  assetOverrides?: AssetOverrides;
  threshold?: number;
}

export interface MatchReleaseResult {
  matched: ReleaseAssetMatch[];
  groups: PlatformAssetGroup[];
  dropped: DroppedAsset[];
  recommendedByTarget: Record<string, ReleaseAssetMatch>;
  unmatchedOverrides: string[];
  warnings: string[];
}

function toMatchRecord(
  asset: RawReleaseAsset,
  os: PlatformOs,
  arch: PlatformArch,
  classification: AssetClassification,
  score: number,
  matchedBy: 'override' | 'heuristic',
  reasons: string[],
): ReleaseAssetMatch {
  return {
    name: asset.name,
    downloadUrl: asset.browserDownloadUrl,
    size: asset.size,
    os,
    arch,
    format: classification.format,
    installMode: classification.installMode,
    ...(classification.variant ? { variant: classification.variant } : {}),
    score,
    recommended: false,
    matchedBy,
    sha256: extractSha256FromDigest(asset.digest),
    digest: asset.digest ?? null,
    reasons,
  };
}

function compareMatches(a: ReleaseAssetMatch, b: ReleaseAssetMatch): number {
  if (a.matchedBy !== b.matchedBy) {
    return a.matchedBy === 'override' ? -1 : 1;
  }
  if (b.score !== a.score) {
    return b.score - a.score;
  }
  return a.name.localeCompare(b.name);
}

function groupAndSelectRecommended(
  matches: ReleaseAssetMatch[],
  threshold: number,
): { groups: PlatformAssetGroup[]; recommendedByTarget: Record<string, ReleaseAssetMatch> } {
  const buckets = new Map<string, ReleaseAssetMatch[]>();
  for (const item of matches) {
    const key = `${item.os}:${item.arch}`;
    const list = buckets.get(key) ?? [];
    list.push(item);
    buckets.set(key, list);
  }

  const groups: PlatformAssetGroup[] = [];
  const recommendedByTarget: Record<string, ReleaseAssetMatch> = {};

  for (const [key, list] of buckets.entries()) {
    list.sort(compareMatches);
    const best = list[0];
    if (!best) {
      continue;
    }
    const qualifies = best.matchedBy === 'override' || best.score >= threshold;
    best.recommended = qualifies;
    if (qualifies) {
      recommendedByTarget[key] = best;
    }
    groups.push({
      os: best.os,
      arch: best.arch,
      recommended: qualifies ? best : null,
      alternatives: qualifies ? list.slice(1) : list,
    });
  }

  groups.sort((a, b) => `${a.os}:${a.arch}`.localeCompare(`${b.os}:${b.arch}`));
  return { groups, recommendedByTarget };
}

function buildOverrideDiagnostics(
  compiled: ReadonlyArray<{ key: string; pattern: string }>,
  matchedKeys: ReadonlySet<string>,
): { unmatchedOverrides: string[]; warnings: string[] } {
  const unmatched = compiled.filter((entry) => !matchedKeys.has(entry.key));
  return {
    unmatchedOverrides: unmatched.map((entry) => entry.key),
    warnings: unmatched.map(
      (entry) => `assetOverrides["${entry.key}"] matched 0 assets (pattern: ${entry.pattern})`,
    ),
  };
}

export function matchReleaseAssets(
  assets: readonly RawReleaseAsset[],
  options: MatchReleaseOptions = {},
): MatchReleaseResult {
  const threshold = options.threshold ?? RECOMMENDATION_THRESHOLD;
  const compiledOverrides = compileOverrides(options.assetOverrides);
  const matchedOverrideKeys = new Set<string>();
  const dropped: DroppedAsset[] = [];
  const overrideMatches: ReleaseAssetMatch[] = [];
  const candidates: Candidate[] = [];

  for (const asset of assets) {
    const overrideHit = findOverrideHit(asset, compiledOverrides);
    if (overrideHit) {
      matchedOverrideKeys.add(overrideHit.key);
      overrideMatches.push(
        toMatchRecord(asset, overrideHit.os, overrideHit.arch, classifyAsset(asset.name), 1, 'override', [
          `override:${overrideHit.key}`,
        ]),
      );
      continue;
    }
    const dropReason = getDropReason(asset.name);
    if (dropReason) {
      dropped.push({ name: asset.name, reason: dropReason });
      continue;
    }
    const classification = classifyAsset(asset.name);
    if (!classification.os) {
      dropped.push({ name: asset.name, reason: 'unclassified-os' });
      continue;
    }
    candidates.push({ asset, classification, inferredArch: false });
  }

  inferMissingArches(candidates);
  const nativeTargets = buildNativeTargetSet(candidates);
  const heuristicMatches = candidates.map((c) => {
    const { score, reasons } = scoreClassifiedAsset({
      classification: c.classification,
      inferredArch: c.inferredArch,
      soleArchiveForTarget: isSoleArchive(c, nativeTargets),
    });
    return toMatchRecord(
      c.asset,
      c.classification.os!,
      c.classification.arch,
      c.classification,
      score,
      'heuristic',
      reasons,
    );
  });

  const { unmatchedOverrides, warnings } = buildOverrideDiagnostics(
    compiledOverrides,
    matchedOverrideKeys,
  );
  const matched = [...overrideMatches, ...heuristicMatches];
  const { groups, recommendedByTarget } = groupAndSelectRecommended(matched, threshold);
  return { matched, groups, dropped, recommendedByTarget, unmatchedOverrides, warnings };
}
