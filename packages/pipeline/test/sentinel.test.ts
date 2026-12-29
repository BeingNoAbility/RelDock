import { describe, expect, it } from 'vitest';
import type {
  AppRegistryEntry,
  CrossRegistryCheck,
  PlatformAssetGroup,
  ReleaseAssetMatch,
  RepoLockEntry,
} from '@reldock/schema';
import {
  detectEncryptedArchiveHint,
  evaluateSentinel,
  type GitHubReleaseData,
  type GitHubRepoMetadata,
} from '../src/index.js';

const NOW = '2026-04-01T12:00:00Z';
const PREV_TIME = '2026-03-01T12:00:00Z';
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);
const DIGEST_A = `sha256:${SHA_A}`;
const DIGEST_B = `sha256:${SHA_B}`;

const ENTRY: AppRegistryEntry = {
  id: 'keepassxc',
  repo: 'keepassxreboot/keepassxc',
  name: 'KeePassXC',
  categories: ['security-privacy'],
  i18n: { en: 'Offline password manager.', zh: '离线密码管理器。' },
};

function makeRepoMeta(overrides: Partial<GitHubRepoMetadata> = {}): GitHubRepoMetadata {
  return {
    id: 1001,
    ownerId: 2002,
    ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/2002?v=4',
    fullName: 'keepassxreboot/keepassxc',
    description: 'Cross-platform password manager',
    topics: ['passwords'],
    homepage: 'https://keepassxc.org',
    licenseSpdxId: 'NOASSERTION',
    archived: false,
    ...overrides,
  };
}

function makeAssetMatch(name: string, size: number, digest: string): ReleaseAssetMatch {
  return {
    name,
    downloadUrl: `https://github.com/keepassxreboot/keepassxc/releases/download/2.7.10/${name}`,
    size,
    os: 'windows',
    arch: 'x64',
    format: 'msi',
    installMode: 'installer',
    score: 0.95,
    recommended: true,
    matchedBy: 'heuristic',
    sha256: digest.slice(7),
    digest,
    reasons: ['format:msi(+0.50)'],
  };
}

function makeRelease(overrides: Partial<GitHubReleaseData> = {}): GitHubReleaseData {
  return {
    id: 900,
    tag: '2.7.10',
    name: 'KeePassXC 2.7.10',
    publishedAt: NOW,
    htmlUrl: 'https://github.com/keepassxreboot/keepassxc/releases/tag/2.7.10',
    prerelease: false,
    body: 'Improved password generator and encrypted KDBX database compatibility.',
    immutable: false,
    assets: [
      {
        name: 'KeePassXC-2.7.10-Win64.msi',
        browserDownloadUrl:
          'https://github.com/keepassxreboot/keepassxc/releases/download/2.7.10/KeePassXC-2.7.10-Win64.msi',
        size: 30_000_000,
        digest: DIGEST_A,
      },
    ],
    ...overrides,
  };
}

function makeLock(overrides: Partial<RepoLockEntry> = {}): RepoLockEntry {
  return {
    repository_id: 1001,
    owner_id: 2002,
    repo: 'keepassxreboot/keepassxc',
    last_tag: '2.7.9',
    last_published_at: PREV_TIME,
    asset_digests: { 'KeePassXC-2.7.9-Win64.msi': DIGEST_A },
    asset_sizes: { 'target:windows:x64': 30_000_000, 'KeePassXC-2.7.9-Win64.msi': 30_000_000 },
    frozen: false,
    freeze_reasons: [],
    locked_at: PREV_TIME,
    ...overrides,
  };
}

function runEval(params: {
  previousLock?: RepoLockEntry;
  repoMeta?: GitHubRepoMetadata;
  release?: GitHubReleaseData;
  assetName?: string;
  assetSize?: number;
  assetDigest?: string;
  crossChecks?: CrossRegistryCheck[];
}) {
  const name = params.assetName ?? 'KeePassXC-2.7.10-Win64.msi';
  const size = params.assetSize ?? 30_000_000;
  const digest = params.assetDigest ?? DIGEST_A;
  const match = makeAssetMatch(name, size, digest);
  const groups: PlatformAssetGroup[] = [
    { os: 'windows', arch: 'x64', recommended: match, alternatives: [] },
  ];
  return evaluateSentinel({
    entry: ENTRY,
    previousLock: params.previousLock,
    repoMeta: params.repoMeta ?? makeRepoMeta(),
    release: params.release ?? makeRelease(),
    matchedAssets: [match],
    assetGroups: groups,
    crossRegistryChecks: params.crossChecks ?? [],
    syncedAt: NOW,
  });
}

describe('sentinel (repo pinning & anomaly freeze)', () => {
  it('pins initial release and allows normal version upgrades without false alarms', () => {
    const initial = runEval({});
    expect(initial.frozen).toBe(false);
    expect(initial.nextLockEntry.repository_id).toBe(1001);
    expect(initial.nextLockEntry.owner_id).toBe(2002);

    const upgraded = runEval({ previousLock: makeLock(), assetSize: 45_000_000 });
    expect(upgraded.frozen).toBe(false);
    expect(upgraded.nextLockEntry.last_tag).toBe('2.7.10');

    // Unchanged release preserves previous locked_at timestamp (idempotent lock)
    const unchangedPrev = makeLock({
      last_tag: '2.7.10',
      last_published_at: NOW,
      asset_digests: { 'KeePassXC-2.7.10-Win64.msi': DIGEST_A },
      asset_sizes: { 'target:windows:x64': 30_000_000, 'KeePassXC-2.7.10-Win64.msi': 30_000_000 },
      locked_at: PREV_TIME,
    });
    const unchanged = runEval({ previousLock: unchangedPrev });
    expect(unchanged.frozen).toBe(false);
    expect(unchanged.nextLockEntry.locked_at).toBe(PREV_TIME);
  });

  it('freezes on owner_id transfer or repository_id change and keeps previous lock', () => {
    const prev = makeLock();
    const result = runEval({
      previousLock: prev,
      repoMeta: makeRepoMeta({ ownerId: 999999 }),
    });
    expect(result.frozen).toBe(true);
    expect(result.reasons.some((r) => r.startsWith('owner-id-changed:'))).toBe(true);
    expect(result.nextLockEntry.owner_id).toBe(prev.owner_id);
    expect(result.nextLockEntry.last_tag).toBe(prev.last_tag);
  });

  it('freezes when an asset digest mutates under the same tag', () => {
    const prev = makeLock({
      last_tag: '2.7.10',
      asset_digests: { 'KeePassXC-2.7.10-Win64.msi': DIGEST_A },
    });
    const result = runEval({
      previousLock: prev,
      assetName: 'KeePassXC-2.7.10-Win64.msi',
      assetDigest: DIGEST_B,
    });
    expect(result.frozen).toBe(true);
    expect(result.reasons).toContain('same-tag-digest-mutated:KeePassXC-2.7.10-Win64.msi');
  });

  it('freezes on version regression', () => {
    const prev = makeLock({ last_tag: '2.8.0' });
    const result = runEval({ previousLock: prev, release: makeRelease({ tag: '2.7.10' }) });
    expect(result.frozen).toBe(true);
    expect(result.reasons).toContain('version-regression:2.8.0->2.7.10');
  });

  it('freezes when core package size jumps > 300%', () => {
    const prev = makeLock({ asset_sizes: { 'target:windows:x64': 20_000_000 } });
    // +250% (70MB) is below +300% threshold
    expect(runEval({ previousLock: prev, assetSize: 70_000_000 }).frozen).toBe(false);
    // +325% (85MB) exceeds +300% threshold
    const surged = runEval({ previousLock: prev, assetSize: 85_000_000 });
    expect(surged.frozen).toBe(true);
    expect(surged.reasons.some((r) => r.startsWith('core-size-jump:target:windows:x64'))).toBe(true);
  });

  it('detects password-protected archive droppers without false-triggering on KeePassXC/Cryptomator', () => {
    expect(
      detectEncryptedArchiveHint(
        'KeePassXC 2.7.10',
        'Improved password generator and encrypted database vault support.',
        ['KeePassXC-2.7.10-Win64.msi'],
      ),
    ).toBeNull();

    expect(
      detectEncryptedArchiveHint(
        'Hotfix Release',
        'Download the file and unzip. Archive password: 2026',
        ['hotfix.zip'],
      ),
    ).toMatch(/^encrypted-archive-hint:/);

    expect(
      detectEncryptedArchiveHint('Update', '解压密码：123456', ['release.7z']),
    ).toMatch(/^encrypted-archive-hint:/);

    expect(
      detectEncryptedArchiveHint('Update', 'Normal notes', ['setup-pass1234.zip']),
    ).toBe('encrypted-archive-asset:setup-pass1234.zip');
  });

  it('freezes immediately on cross-registry hash mismatch', () => {
    const result = runEval({
      previousLock: makeLock(),
      crossChecks: [
        {
          source: 'homebrew-cask',
          status: 'mismatch',
          upstreamVersion: '2.7.10',
          upstreamSha256: SHA_B,
          checkedAt: NOW,
        },
      ],
    });
    expect(result.frozen).toBe(true);
    expect(result.reasons).toContain('cross-registry-hash-mismatch:homebrew-cask');
  });
});
