import type { AppRegistryEntry, PlatformAssetGroup, ReleaseAssetMatch, RepoLockEntry } from '@reldock/schema';
import {
  evaluateSentinel,
  parseHomebrewCasks,
  verifyCrossRegistry,
  type GitHubReleaseData,
  type GitHubRepoMetadata,
} from '../../packages/pipeline/src/index.js';

export interface Stage2SelfTestResult {
  name: string;
  category: 'sentinel' | 'cross-registry';
  expected: string;
  actual: string;
  passed: boolean;
}

const NOW = '2026-04-01T12:00:00Z';
const PREV_TIME = '2026-03-01T12:00:00Z';
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);
const DIGEST_A = `sha256:${SHA_A}`;
const DIGEST_B = `sha256:${SHA_B}`;
const ASSET_URL = 'https://github.com/demo/app/releases/download/v1.17.0/Demo-1.17.0-macos.dmg';

const DEMO_ENTRY: AppRegistryEntry = {
  id: 'demo-app',
  repo: 'demo/app',
  name: 'Demo App',
  categories: ['utilities'],
  i18n: { en: 'Demo app.', zh: '示例应用。' },
  ecosystems: { homebrewCask: 'demo-app' },
};

function makeBaseLock(overrides: Partial<RepoLockEntry> = {}): RepoLockEntry {
  return {
    repository_id: 1001,
    owner_id: 2002,
    repo: 'demo/app',
    last_tag: 'v1.16.0',
    last_published_at: PREV_TIME,
    asset_digests: { 'Demo-1.16.0-macos.dmg': DIGEST_A },
    asset_sizes: { 'target:macos:universal': 20_000_000 },
    frozen: false,
    freeze_reasons: [],
    locked_at: PREV_TIME,
    ...overrides,
  };
}

function makeBaseRepo(overrides: Partial<GitHubRepoMetadata> = {}): GitHubRepoMetadata {
  return {
    id: 1001,
    ownerId: 2002,
    ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/2002?v=4',
    fullName: 'demo/app',
    description: 'Demo application',
    topics: [],
    homepage: null,
    licenseSpdxId: 'MIT',
    archived: false,
    ...overrides,
  };
}

function makeBaseRelease(overrides: Partial<GitHubReleaseData> = {}): GitHubReleaseData {
  return {
    id: 10,
    tag: 'v1.17.0',
    name: 'v1.17.0',
    publishedAt: NOW,
    htmlUrl: 'https://github.com/demo/app/releases/tag/v1.17.0',
    prerelease: false,
    body: 'Routine stability update.',
    immutable: false,
    assets: [{ name: 'Demo-1.17.0-macos.dmg', browserDownloadUrl: ASSET_URL, size: 22_000_000, digest: DIGEST_A }],
    ...overrides,
  };
}

function runSentinelCase(params: {
  lock?: RepoLockEntry;
  repo?: GitHubRepoMetadata;
  release?: GitHubReleaseData;
  size?: number;
  digest?: string;
}) {
  const digest = params.digest ?? DIGEST_A;
  const match: ReleaseAssetMatch = {
    name: 'Demo-1.17.0-macos.dmg',
    downloadUrl: ASSET_URL,
    size: params.size ?? 22_000_000,
    os: 'macos',
    arch: 'universal',
    format: 'dmg',
    installMode: 'installer',
    score: 0.95,
    recommended: true,
    matchedBy: 'heuristic',
    sha256: digest.slice(7),
    digest,
    reasons: [],
  };
  const groups: PlatformAssetGroup[] = [{ os: 'macos', arch: 'universal', recommended: match, alternatives: [] }];
  return evaluateSentinel({
    entry: DEMO_ENTRY,
    previousLock: params.lock ?? makeBaseLock(),
    repoMeta: params.repo ?? makeBaseRepo(),
    release: params.release ?? makeBaseRelease(),
    matchedAssets: [match],
    assetGroups: groups,
    crossRegistryChecks: [],
    syncedAt: NOW,
  });
}

function runCrossProbe(brewVersion: string, brewSha: string, ghDigest: string | null) {
  const brew = parseHomebrewCasks([{ token: 'demo-app', version: brewVersion, url: ASSET_URL, sha256: brewSha }]);
  return verifyCrossRegistry(
    DEMO_ENTRY,
    'v1.17.0',
    [{ name: 'Demo-1.17.0-macos.dmg', browserDownloadUrl: ASSET_URL, size: 22_000_000, digest: ghDigest }],
    { homebrewCasks: brew, scoopManifests: new Map() },
    NOW,
  )[0];
}

function makeResult(
  category: 'sentinel' | 'cross-registry',
  name: string,
  expected: string,
  actual: string,
  passed: boolean,
): Stage2SelfTestResult {
  return { category, name, expected, actual, passed };
}

function crossNeutralCase(
  name: string,
  expected: string,
  brewVersion: string,
  brewSha: string,
  ghDigest: string | null,
): Stage2SelfTestResult {
  const status = runCrossProbe(brewVersion, brewSha, ghDigest)?.status ?? 'none';
  return makeResult('cross-registry', name, expected, status, status === expected);
}

function runCrossChecks(): Stage2SelfTestResult[] {
  const mismatch = runCrossProbe('1.17.0', SHA_B, DIGEST_A);
  const freeze = evaluateSentinel({
    entry: DEMO_ENTRY,
    previousLock: makeBaseLock(),
    repoMeta: makeBaseRepo(),
    release: makeBaseRelease(),
    matchedAssets: [],
    assetGroups: [],
    crossRegistryChecks: mismatch ? [mismatch] : [],
    syncedAt: NOW,
  });
  const mStatus = mismatch?.status ?? 'none';
  return [
    crossNeutralCase('2025-06-03 前旧包 digest=null 保持中性不误报', 'unavailable', '1.17.0', SHA_A, null),
    crossNeutralCase('Homebrew Cask :no_check 保持中性不误报', 'unavailable', '1.17.0', 'no_check', DIGEST_A),
    crossNeutralCase('上游版本滞后 (1.16.0 vs v1.17.0) 标 pending 不误报', 'pending', '1.16.0', SHA_B, DIGEST_A),
    makeResult(
      'cross-registry',
      '同版本 + 同 GitHub URL + 双非空哈希冲突 -> 触发冻结',
      'mismatch + frozen',
      `${mStatus} + ${freeze.frozen ? 'frozen' : 'ok'}`,
      mStatus === 'mismatch' && freeze.frozen,
    ),
  ];
}

export function runStage2SelfTests(): Stage2SelfTestResult[] {
  const hijack = runSentinelCase({ repo: makeBaseRepo({ ownerId: 9999 }) });
  const mutated = runSentinelCase({
    lock: makeBaseLock({ last_tag: 'v1.17.0', asset_digests: { 'Demo-1.17.0-macos.dmg': DIGEST_A } }),
    digest: DIGEST_B,
  });
  const regressed = runSentinelCase({ lock: makeBaseLock({ last_tag: 'v1.18.0' }) });
  const surged = runSentinelCase({ size: 85_000_000 });
  const encrypted = runSentinelCase({ release: makeBaseRelease({ body: '请下载压缩包，解压密码：2026' }) });

  return [
    makeResult('sentinel', '仓库 owner_id 变更（过户/劫持）自动冻结并保留旧锁', 'frozen + owner_id=2002', `${hijack.frozen ? 'frozen' : 'ok'} (owner_id=${hijack.nextLockEntry.owner_id})`, hijack.frozen && hijack.nextLockEntry.owner_id === 2002),
    makeResult('sentinel', '同 tag 资产 digest 突变自动冻结', 'same-tag-digest-mutated', mutated.reasons[0] ?? 'none', mutated.frozen && mutated.reasons.some((r) => r.startsWith('same-tag-digest-mutated:'))),
    makeResult('sentinel', '版本号倒退 (v1.18.0 -> v1.17.0) 自动冻结', 'version-regression', regressed.reasons[0] ?? 'none', regressed.frozen && regressed.reasons.some((r) => r.startsWith('version-regression:'))),
    makeResult('sentinel', '核心包体积突增 > 300% (20MB -> 85MB) 自动冻结', 'core-size-jump', surged.reasons[0] ?? 'none', surged.frozen && surged.reasons.some((r) => r.startsWith('core-size-jump:'))),
    makeResult('sentinel', '含加密压缩包提示（解压密码）自动冻结', 'encrypted-archive-hint', encrypted.reasons[0] ?? 'none', encrypted.frozen && encrypted.reasons.some((r) => r.startsWith('encrypted-archive-hint:'))),
    ...runCrossChecks(),
  ];
}
