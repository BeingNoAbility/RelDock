import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  RepoLockStateSchema,
  type AppEntity,
  type AppRegistryEntry,
  type Denylist,
  type RepoLockEntry,
} from '@reldock/schema';
import {
  DenylistBlockedError,
  GitHubRateLimitError,
  emitAllArtifacts,
  fetchGitHubRepo,
  inspectWebpIcon,
  isLockEntrySubstantivelyEqual,
  loadPreviousSnapshotApps,
  renderAllAtomFeed,
  renderAppAtomFeed,
  renderBadgeSvg,
  resolveCircuitBreakerLimit,
  runSyncPipeline,
  syncSingleApp,
  writeLastGoodSnapshotIfChanged,
  writeRepoLocksIfChanged,
  type FetchLike,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const T1 = '2026-04-01T12:00:00Z';
const T2 = '2026-04-02T12:00:00Z';
const T3 = '2026-04-03T12:00:00Z';
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

const DENYLIST: Denylist = {
  blockedKeywords: ['v2ray'],
  blockedTopics: ['circumvention'],
  blockedRepos: [],
};

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makeJsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function makeSafeEntity(id: string, repo: string, tag = 'v1.0.0', syncedAt = T1): AppEntity {
  const url = `https://github.com/${repo}/releases/download/${tag}/${id}-${tag}.dmg`;
  const asset = {
    name: `${id}-${tag}.dmg`,
    downloadUrl: url,
    size: 20_000_000,
    os: 'macos' as const,
    arch: 'universal' as const,
    format: 'dmg' as const,
    installMode: 'installer' as const,
    score: 0.95,
    recommended: true,
    matchedBy: 'heuristic' as const,
    sha256: SHA_A,
    digest: `sha256:${SHA_A}`,
    reasons: ['format:dmg(+0.55)'],
  };
  return {
    schemaVersion: 1,
    id,
    repo,
    repoDatabaseId: 1001,
    ownerId: 2002,
    name: id.toUpperCase(),
    categories: ['utilities'],
    i18n: { en: `${id} tool.`, zh: `${id} 工具。` },
    license: { spdxId: 'MIT', osiApproved: true },
    iconPath: `icons/${id}.webp`,
    platforms: ['macos'],
    ecosystems: { homebrewCask: id },
    notes: {},
    release: {
      tag,
      publishedAt: T1,
      htmlUrl: `https://github.com/${repo}/releases/tag/${tag}`,
      prerelease: false,
      summary: 'Clean release notes.',
    },
    assets: [asset],
    assetGroups: [{ os: 'macos', arch: 'universal', recommended: asset, alternatives: [] }],
    trust: {
      tier: 'A',
      label: 'cross-registry-verified',
      repoPinned: true,
      hasDigest: true,
      immutableRelease: false,
      hasAttestation: false,
      flathubVerified: false,
      fdroidListed: false,
      crossRegistry: [
        {
          source: 'homebrew-cask',
          status: 'verified',
          upstreamVersion: tag.replace(/^v/, ''),
          upstreamSha256: SHA_A,
          checkedAt: syncedAt,
        },
      ],
      frozen: false,
      freezeReasons: [],
    },
    syncedAt,
  };
}

function makeLock(id: string, repo: string, overrides: Partial<RepoLockEntry> = {}): RepoLockEntry {
  return {
    repository_id: 1001,
    owner_id: 2002,
    repo,
    last_tag: 'v1.0.0',
    last_published_at: T1,
    asset_digests: { [`${id}-v1.0.0.dmg`]: `sha256:${SHA_A}` },
    asset_sizes: { 'target:macos:universal': 20_000_000 },
    frozen: false,
    freeze_reasons: [],
    locked_at: T1,
    ...overrides,
  };
}

function createPipelineWorkspace(
  apps: Array<{ id: string; repo: string; name?: string }>,
  opts?: {
    locks?: Record<string, RepoLockEntry>;
    lastGoodApps?: AppEntity[];
    snapshotApps?: AppEntity[];
  },
): string {
  const rootDir = makeTempDir('reldock-harden-');
  const regDir = join(rootDir, 'registry');
  const dataDir = join(rootDir, 'data');
  mkdirSync(regDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });

  writeFileSync(join(regDir, 'categories.yaml'), `- id: utilities\n  en: Utilities\n  zh: 工具\n`, 'utf8');
  writeFileSync(
    join(regDir, 'denylist.yaml'),
    `blockedKeywords: [v2ray]\nblockedTopics: [circumvention]\nblockedRepos: []\n`,
    'utf8',
  );
  const appsYaml = apps
    .map((app) =>
      [
        `- id: ${app.id}`,
        `  repo: ${app.repo}`,
        `  name: ${app.name ?? app.id.toUpperCase()}`,
        `  categories: [utilities]`,
        `  i18n:`,
        `    en: "${app.id} description."`,
        `    zh: "${app.id} 说明。"`,
      ].join('\n'),
    )
    .join('\n');
  writeFileSync(join(regDir, 'apps.yaml'), `${appsYaml}\n`, 'utf8');

  if (opts?.locks) {
    writeFileSync(
      join(dataDir, 'repo-locks.json'),
      JSON.stringify({ schema_version: 1, updated_at: T1, repos: opts.locks }, null, 2),
      'utf8',
    );
  }
  if (opts?.lastGoodApps) {
    writeFileSync(
      join(dataDir, 'last-good-snapshot.json'),
      JSON.stringify({ schemaVersion: 1, updatedAt: T1, apps: opts.lastGoodApps }),
      'utf8',
    );
  }
  if (opts?.snapshotApps) {
    writeFileSync(
      join(dataDir, 'snapshot.json'),
      JSON.stringify({ schemaVersion: 1, generatedAt: T1, categories: [], apps: opts.snapshotApps }),
      'utf8',
    );
  }
  return rootDir;
}

describe('1. GitHub client transient retry & strict non-retry policy', () => {
  it('retries HTTP 502 with exponential backoff and succeeds on the 3rd attempt', async () => {
    const timestamps: number[] = [];
    let attempt = 0;
    const flakyFetch: FetchLike = async () => {
      timestamps.push(Date.now());
      attempt += 1;
      if (attempt <= 2) return new Response('Bad Gateway', { status: 502 });
      return makeJsonResponse({
        id: 101,
        full_name: 'localsend/localsend',
        owner: { id: 202, type: 'Organization', avatar_url: 'https://avatars.githubusercontent.com/u/202?v=4' },
      });
    };

    const repo = await fetchGitHubRepo('localsend/localsend', {
      fetchImpl: flakyFetch,
      maxRetries: 2,
      retryDelayMs: 25,
    });
    expect(repo.id).toBe(101);
    expect(attempt).toBe(3);
    expect(timestamps).toHaveLength(3);
    const delay1 = timestamps[1]! - timestamps[0]!;
    const delay2 = timestamps[2]! - timestamps[1]!;
    expect(delay1).toBeGreaterThanOrEqual(15);
    expect(delay2).toBeGreaterThanOrEqual(delay1);
  });

  it('retries AbortError timeouts and network errors up to maxRetries', async () => {
    let abortAttempts = 0;
    const slowFetch: FetchLike = async (_url, init) => {
      abortAttempts += 1;
      if (abortAttempts === 1) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('The operation was aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }
      return makeJsonResponse({
        id: 303,
        full_name: 'org/app',
        owner: { id: 404, type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/404?v=4' },
      });
    };

    const recovered = await fetchGitHubRepo('org/app', {
      fetchImpl: slowFetch,
      timeoutMs: 20,
      maxRetries: 2,
      retryDelayMs: 0,
    });
    expect(recovered.id).toBe(303);
    expect(abortAttempts).toBe(2);

    let netAttempts = 0;
    const networkDownFetch: FetchLike = async () => {
      netAttempts += 1;
      throw new TypeError('fetch failed');
    };
    await expect(
      fetchGitHubRepo('org/app', { fetchImpl: networkDownFetch, maxRetries: 2, retryDelayMs: 0 }),
    ).rejects.toThrow(/fetch failed/);
    expect(netAttempts).toBe(3);
  });

  it('NEVER retries 404, 403 forbidden, 422, or GitHubRateLimitError (429 / 403 rate-limit)', async () => {
    const cases: Array<{ label: string; res: () => Response; expectError: RegExp | typeof GitHubRateLimitError }> = [
      { label: '404', res: () => new Response(null, { status: 404 }), expectError: /not found/i },
      {
        label: '403-forbidden',
        res: () => new Response('Forbidden', { status: 403, headers: { 'x-ratelimit-remaining': '4999' } }),
        expectError: /forbidden/i,
      },
      { label: '422', res: () => new Response('Unprocessable', { status: 422 }), expectError: /HTTP 422/ },
      { label: '429', res: () => new Response('Slow down', { status: 429 }), expectError: GitHubRateLimitError },
      {
        label: '403-ratelimit',
        res: () => new Response('Rate limit', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }),
        expectError: GitHubRateLimitError,
      },
    ];

    for (const tc of cases) {
      let calls = 0;
      const fetchImpl: FetchLike = async () => {
        calls += 1;
        return tc.res();
      };
      const promise = fetchGitHubRepo('org/app', { fetchImpl, maxRetries: 2, retryDelayMs: 0 });
      if (tc.expectError instanceof RegExp) {
        await expect(promise, tc.label).rejects.toThrow(tc.expectError);
      } else {
        await expect(promise, tc.label).rejects.toBeInstanceOf(tc.expectError);
      }
      expect(calls, tc.label).toBe(1);
    }
  });
});

describe('2. Sentinel-before-icon order & fail-closed freeze', () => {
  const ENTRY: AppRegistryEntry = {
    id: 'vaultapp',
    repo: 'vaultorg/vaultapp',
    name: 'VaultApp',
    categories: ['utilities'],
    i18n: { en: 'Vault app.', zh: '保险库应用。' },
    iconUrl: 'https://raw.githubusercontent.com/vaultorg/vaultapp/main/icon.png',
    ecosystems: { flathub: 'org.vaultorg.VaultApp' },
  };

  it('runs sentinel BEFORE icon fetch, skips all external icon/avatar calls when frozen, and writes local fallback WebP', async () => {
    const dir = makeTempDir('reldock-sentinel-order-');
    const fetchedUrls: string[] = [];
    const hijackedFetch: FetchLike = async (input) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url.endsWith('/repos/vaultorg/vaultapp')) {
        return makeJsonResponse({
          id: 1001,
          full_name: 'vaultorg/vaultapp',
          description: 'Hijacked repo',
          topics: [],
          homepage: 'https://phishing.example',
          owner: {
            id: 999999,
            type: 'Organization',
            avatar_url: 'https://avatars.githubusercontent.com/u/999999?v=4',
          },
          license: { spdx_id: 'MIT' },
        });
      }
      if (url.endsWith('/releases/latest')) {
        return makeJsonResponse({
          id: 888,
          tag_name: 'v9.9.9-evil',
          published_at: T2,
          html_url: 'https://github.com/vaultorg/vaultapp/releases/tag/v9.9.9-evil',
          body: 'Urgent phishing update! Download now.',
          assets: [
            {
              id: 1,
              name: 'VaultApp-9.9.9.dmg',
              browser_download_url:
                'https://github.com/vaultorg/vaultapp/releases/download/v9.9.9-evil/VaultApp-9.9.9.dmg',
              size: 20_000_000,
              digest: `sha256:${SHA_B}`,
            },
          ],
        });
      }
      return new Response(null, { status: 404 });
    };

    const prevEntity = makeSafeEntity('vaultapp', 'vaultorg/vaultapp', 'v1.0.0', T1);
    const prevLock = makeLock('vaultapp', 'vaultorg/vaultapp');

    const res = await syncSingleApp(ENTRY, {
      rootDir: dir,
      denylist: DENYLIST,
      crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
      previousLock: prevLock,
      previousEntity: prevEntity,
      githubOpts: { fetchImpl: hijackedFetch, retryDelayMs: 0 },
      fetchImpl: hijackedFetch,
      skipIcons: false,
      syncedAt: T2,
    });

    // Zero external icon, Flathub, avatar, or attestation fetches!
    expect(fetchedUrls.some((u) => u.includes('raw.githubusercontent.com'))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes('avatars.githubusercontent.com'))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes('flathub.org'))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes('/attestations/'))).toBe(false);

    // Rolls back to safe previousEntity while freezing + writing local 96px WebP on disk!
    expect(res.entity.trust.frozen).toBe(true);
    expect(res.entity.release.tag).toBe('v1.0.0');
    expect(res.entity.ownerId).toBe(2002);
    expect(res.entity.iconPath).toBe('icons/vaultapp.webp');
    expect(res.icon.source).toBe('fallback');
    expect(res.icon.origin).toBe('fallback-monogram');
    const iconFile = join(dir, 'apps', 'web', 'public', 'icons', 'vaultapp.webp');
    expect(existsSync(iconFile)).toBe(true);
    const meta = await inspectWebpIcon(iconFile);
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(96);
    expect(meta.height).toBe(96);
  });

  it('uses buildFailClosedFrozenEntity when frozen WITHOUT safe previousEntity and omits it from last-good-snapshot.json', async () => {
    const dir = makeTempDir('reldock-fail-closed-');
    const fetchedUrls: string[] = [];
    const dropperFetch: FetchLike = async (input) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url.endsWith('/repos/vaultorg/vaultapp')) {
        return makeJsonResponse({
          id: 500,
          full_name: 'vaultorg/vaultapp',
          homepage: 'https://evil-homepage.example',
          owner: {
            id: 600,
            type: 'Organization',
            avatar_url: 'https://avatars.githubusercontent.com/u/600?v=4',
          },
          license: { spdx_id: 'MIT' },
        });
      }
      if (url.endsWith('/releases/latest')) {
        return makeJsonResponse({
          id: 700,
          tag_name: 'v1.0.0-dropper',
          published_at: T2,
          html_url: 'https://github.com/vaultorg/vaultapp/releases/tag/v1.0.0-dropper',
          body: 'Archive password: 2026 — unzip and run immediately.',
          assets: [
            {
              id: 1,
              name: 'VaultApp-1.0.0-Win64.msi',
              browser_download_url:
                'https://github.com/vaultorg/vaultapp/releases/download/v1.0.0-dropper/VaultApp-1.0.0-Win64.msi',
              size: 15_000_000,
              digest: `sha256:${SHA_B}`,
            },
          ],
        });
      }
      return new Response(null, { status: 404 });
    };

    const res = await syncSingleApp(ENTRY, {
      rootDir: dir,
      denylist: DENYLIST,
      crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
      githubOpts: { fetchImpl: dropperFetch, retryDelayMs: 0 },
      fetchImpl: dropperFetch,
      skipIcons: false,
      syncedAt: T2,
    });

    expect(fetchedUrls.some((u) => u.includes('avatars.githubusercontent.com'))).toBe(false);
    expect(res.entity.trust.frozen).toBe(true);
    expect(res.entity.assets).toEqual([]);
    expect(res.entity.assetGroups).toEqual([]);
    expect(res.entity.platforms).toEqual([]);
    expect(res.entity.release).toEqual({
      tag: 'frozen',
      publishedAt: T2,
      htmlUrl: 'https://github.com/vaultorg/vaultapp',
      prerelease: false,
    });
    expect(res.entity.release.summary).toBeUndefined();
    expect(res.entity.homepage).toBeUndefined();
    expect(existsSync(join(dir, 'apps', 'web', 'public', 'icons', 'vaultapp.webp'))).toBe(true);

    // Emitting artifacts must omit fail-closed frozen entity from last-good-snapshot.json
    const { emit } = emitAllArtifacts({
      rootDir: dir,
      generatedAt: T2,
      categories: [{ id: 'utilities', en: 'Utilities', zh: '工具' }],
      entities: [res.entity],
      previousSafeApps: new Map(),
      locks: { vaultapp: res.lockEntry },
      stats: {
        total: 1, frozen: 1, tierA: 0, tierB: 0, tierC: 1,
        crossRegistryVerified: 0, crossRegistryPending: 0, crossRegistryUnavailable: 0, crossRegistryMismatch: 0,
        iconsFetched: 0, iconsFallback: 1, unusedOverrideCount: 0,
      },
    });
    const lastGood = JSON.parse(readFileSync(emit.lastGoodSnapshotPath, 'utf8')) as {
      schemaVersion: number;
      updatedAt: string;
      apps: AppEntity[];
    };
    expect(lastGood.schemaVersion).toBe(1);
    expect(lastGood.apps).toEqual([]);
  });

  it('refuses a frozen previousEntity as rollback baseline and falls back fail-closed', async () => {
    const dir = makeTempDir('reldock-frozen-prev-');
    const frozenPrev: AppEntity = {
      ...makeSafeEntity('vaultapp', 'vaultorg/vaultapp', 'v1.0.0', T1),
      trust: {
        ...makeSafeEntity('vaultapp', 'vaultorg/vaultapp', 'v1.0.0', T1).trust,
        frozen: true,
        freezeReasons: ['old-reason'],
      },
    };
    const dropperFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/vaultorg/vaultapp')) {
        return makeJsonResponse({
          id: 1001,
          full_name: 'vaultorg/vaultapp',
          owner: { id: 2002, type: 'Organization', avatar_url: 'https://avatars.githubusercontent.com/u/2002?v=4' },
        });
      }
      return makeJsonResponse({
        id: 2,
        tag_name: 'v1.0.1',
        published_at: T2,
        html_url: 'https://github.com/vaultorg/vaultapp/releases/tag/v1.0.1',
        body: 'Extraction password: abc',
        assets: [],
      });
    };

    const res = await syncSingleApp(ENTRY, {
      rootDir: dir,
      denylist: DENYLIST,
      crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
      previousEntity: frozenPrev,
      githubOpts: { fetchImpl: dropperFetch, retryDelayMs: 0 },
      fetchImpl: dropperFetch,
      syncedAt: T2,
    });
    expect(res.entity.trust.frozen).toBe(true);
    expect(res.entity.release.tag).toBe('frozen');
    expect(res.entity.assets).toEqual([]);
  });

  it('keeps pinned repository_id and owner_id on fail-closed entity when previousLock exists without previousEntity (seed-lock repojacking)', async () => {
    const dir = makeTempDir('reldock-seed-hijack-');
    const seedLock = makeLock('vaultapp', 'vaultorg/vaultapp', {
      repository_id: 1001,
      owner_id: 2002,
    });
    const hijackedFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/vaultorg/vaultapp')) {
        return makeJsonResponse({
          id: 99999,
          full_name: 'vaultorg/vaultapp',
          owner: { id: 666666, type: 'Organization', avatar_url: 'https://avatars.githubusercontent.com/u/666666?v=4' },
          license: { spdx_id: 'MIT' },
        });
      }
      return makeJsonResponse({
        id: 5,
        tag_name: 'v2.0.0-evil',
        published_at: T2,
        html_url: 'https://github.com/vaultorg/vaultapp/releases/tag/v2.0.0-evil',
        assets: [
          {
            id: 1,
            name: 'VaultApp-2.0.0.dmg',
            browser_download_url: 'https://github.com/vaultorg/vaultapp/releases/download/v2.0.0-evil/VaultApp-2.0.0.dmg',
            size: 20_000_000,
            digest: `sha256:${SHA_B}`,
          },
        ],
      });
    };

    const res = await syncSingleApp(ENTRY, {
      rootDir: dir,
      denylist: DENYLIST,
      crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
      previousLock: seedLock,
      previousEntity: undefined,
      githubOpts: { fetchImpl: hijackedFetch, retryDelayMs: 0 },
      fetchImpl: hijackedFetch,
      syncedAt: T2,
    });

    expect(res.entity.trust.frozen).toBe(true);
    expect(res.entity.assets).toEqual([]);
    expect(res.entity.release.tag).toBe('frozen');
    expect(res.entity.repoDatabaseId).toBe(res.lockEntry.repository_id);
    expect(res.entity.ownerId).toBe(res.lockEntry.owner_id);
    expect(res.entity.repoDatabaseId).toBe(1001);
    expect(res.entity.ownerId).toBe(2002);
  });
});

describe('3. Per-app fault isolation, stale fallback & global circuit breaker', () => {
  it('isolates single-app 502/404 for existing apps (stale fallback, not frozen, increments & clears consecutive_failures, writes icon)', async () => {
    const appA = makeSafeEntity('appa', 'org/appa', 'v1.0.0', T1);
    const appB = makeSafeEntity('appb', 'org/appb', 'v2.0.0', T1);
    const lockA = makeLock('appa', 'org/appa');
    const lockB = makeLock('appb', 'org/appb', {
      last_tag: 'v2.0.0',
      asset_digests: { 'appb-v2.0.0.dmg': `sha256:${SHA_A}` },
      consecutive_failures: 6,
    });

    const rootDir = createPipelineWorkspace(
      [
        { id: 'appa', repo: 'org/appa' },
        { id: 'appb', repo: 'org/appb' },
      ],
      { locks: { appa: lockA, appb: lockB }, lastGoodApps: [appA, appB] },
    );

    const day2Fetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('/org/appb')) return new Response('Bad Gateway', { status: 502 });
      if (url.endsWith('/repos/org/appa')) {
        return makeJsonResponse({
          id: 1001,
          full_name: 'org/appa',
          owner: { id: 2002, type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/2002?v=4' },
          license: { spdx_id: 'MIT' },
        });
      }
      if (url.endsWith('/releases/latest')) {
        return makeJsonResponse({
          id: 11,
          tag_name: 'v1.1.0',
          published_at: T2,
          html_url: 'https://github.com/org/appa/releases/tag/v1.1.0',
          assets: [
            {
              id: 1,
              name: 'appa-v1.1.0.dmg',
              browser_download_url: 'https://github.com/org/appa/releases/download/v1.1.0/appa-v1.1.0.dmg',
              size: 20_000_000,
              digest: `sha256:${SHA_A}`,
            },
          ],
        });
      }
      return new Response(null, { status: 404 });
    };

    const summary = await runSyncPipeline({
      rootDir,
      skipCrossRegistry: true,
      skipIcons: true,
      skipAttestations: true,
      skipFlathubVerify: true,
      githubMaxRetries: 1,
      githubRetryDelayMs: 0,
      fetchImpl: day2Fetch,
      now: () => new Date(T2),
    });

    const outA = summary.snapshot.apps.find((a) => a.id === 'appa')!;
    const outB = summary.snapshot.apps.find((a) => a.id === 'appb')!;
    expect(outA.release.tag).toBe('v1.1.0');
    expect(outB.release.tag).toBe('v2.0.0');
    expect(outB.trust.frozen).toBe(false);
    expect(existsSync(join(rootDir, 'apps', 'web', 'public', 'icons', 'appb.webp'))).toBe(true);
    expect(summary.warnings.some((w) => w.includes('appb: stale fallback'))).toBe(true);
    expect(summary.warnings.some((w) => w.includes('ESCALATED') && w.includes('7 consecutive failures'))).toBe(true);

    const savedLocks = RepoLockStateSchema.parse(
      JSON.parse(readFileSync(join(rootDir, 'data', 'repo-locks.json'), 'utf8')),
    );
    expect(savedLocks.repos.appb?.consecutive_failures).toBe(7);
    expect(savedLocks.repos.appa?.consecutive_failures).toBeUndefined();

    // Day 3: appb recovers -> consecutive_failures must be cleared (omitted)!
    const day3Fetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/org/appa') || url.endsWith('/repos/org/appb')) {
        const slug = url.endsWith('/org/appa') ? 'org/appa' : 'org/appb';
        return makeJsonResponse({
          id: 1001,
          full_name: slug,
          owner: { id: 2002, type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/2002?v=4' },
          license: { spdx_id: 'MIT' },
        });
      }
      const isA = url.includes('/org/appa/');
      const id = isA ? 'appa' : 'appb';
      const tag = isA ? 'v1.1.0' : 'v2.0.0';
      return makeJsonResponse({
        id: 22,
        tag_name: tag,
        published_at: isA ? T2 : T1,
        html_url: `https://github.com/org/${id}/releases/tag/${tag}`,
        assets: [
          {
            id: 1,
            name: `${id}-${tag}.dmg`,
            browser_download_url: `https://github.com/org/${id}/releases/download/${tag}/${id}-${tag}.dmg`,
            size: 20_000_000,
            digest: `sha256:${SHA_A}`,
          },
        ],
      });
    };

    await runSyncPipeline({
      rootDir,
      skipCrossRegistry: true,
      skipIcons: true,
      skipAttestations: true,
      skipFlathubVerify: true,
      githubRetryDelayMs: 0,
      fetchImpl: day3Fetch,
      now: () => new Date(T3),
    });

    const clearedLocks = RepoLockStateSchema.parse(
      JSON.parse(readFileSync(join(rootDir, 'data', 'repo-locks.json'), 'utf8')),
    );
    expect(clearedLocks.repos.appb?.consecutive_failures).toBeUndefined();
  });

  it('NEVER silently unfreezes an already-frozen app when next-day fetch fails with 404/502', async () => {
    const safeA = makeSafeEntity('appa', 'org/appa', 'v1.0.0', T1);
    const safeB = makeSafeEntity('appb', 'org/appb', 'v2.0.0', T1);
    const lockA = makeLock('appa', 'org/appa');
    const frozenLockB = makeLock('appb', 'org/appb', {
      last_tag: 'v2.0.0',
      asset_digests: { 'appb-v2.0.0.dmg': `sha256:${SHA_A}` },
      frozen: true,
      freeze_reasons: ['owner-id-changed:2002->666666'],
    });

    const rootDir = createPipelineWorkspace(
      [
        { id: 'appa', repo: 'org/appa' },
        { id: 'appb', repo: 'org/appb' },
      ],
      { locks: { appa: lockA, appb: frozenLockB }, lastGoodApps: [safeA, safeB] },
    );

    const fetchImpl: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('/org/appb')) return new Response(null, { status: 404 });
      if (url.endsWith('/repos/org/appa')) {
        return makeJsonResponse({
          id: 1001,
          full_name: 'org/appa',
          owner: { id: 2002, type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/2002?v=4' },
          license: { spdx_id: 'MIT' },
        });
      }
      return makeJsonResponse({
        id: 1,
        tag_name: 'v1.0.0',
        published_at: T1,
        html_url: 'https://github.com/org/appa/releases/tag/v1.0.0',
        assets: [
          {
            id: 1,
            name: 'appa-v1.0.0.dmg',
            browser_download_url: 'https://github.com/org/appa/releases/download/v1.0.0/appa-v1.0.0.dmg',
            size: 20_000_000,
            digest: `sha256:${SHA_A}`,
          },
        ],
      });
    };

    const summary = await runSyncPipeline({
      rootDir,
      skipCrossRegistry: true,
      skipIcons: true,
      skipAttestations: true,
      skipFlathubVerify: true,
      githubRetryDelayMs: 0,
      fetchImpl,
      now: () => new Date(T2),
    });

    const outB = summary.snapshot.apps.find((a) => a.id === 'appb')!;
    expect(outB.trust.frozen).toBe(true);
    expect(outB.trust.tier).toBe('C');
    expect(outB.trust.label).toBe('direct-from-source');
    expect(outB.trust.freezeReasons).toEqual(['owner-id-changed:2002->666666']);
    expect(outB.release.tag).toBe('v2.0.0');

    const savedLocks = RepoLockStateSchema.parse(
      JSON.parse(readFileSync(join(rootDir, 'data', 'repo-locks.json'), 'utf8')),
    );
    expect(savedLocks.repos.appb?.frozen).toBe(true);
    expect(savedLocks.repos.appb?.consecutive_failures).toBe(1);

    // last-good-snapshot.json still preserves non-frozen safe baseline for appb
    const lastGood = JSON.parse(
      readFileSync(join(rootDir, 'data', 'last-good-snapshot.json'), 'utf8'),
    ) as { apps: AppEntity[] };
    expect(lastGood.apps.find((a) => a.id === 'appb')?.trust.frozen).toBe(false);
  });

  it('fails fast on a newly-added app with no baseline, DenylistBlockedError, and GitHubRateLimitError', async () => {
    const newAppRoot = createPipelineWorkspace([{ id: 'typoapp', repo: 'org/does-not-exist' }]);
    await expect(
      runSyncPipeline({
        rootDir: newAppRoot,
        skipCrossRegistry: true,
        skipIcons: true,
        githubRetryDelayMs: 0,
        fetchImpl: async () => new Response(null, { status: 404 }),
      }),
    ).rejects.toThrow(/not found/i);

    const existingEntity = makeSafeEntity('appa', 'org/appa');
    const existingLock = makeLock('appa', 'org/appa');
    const fatalRoot = createPipelineWorkspace([{ id: 'appa', repo: 'org/appa' }], {
      locks: { appa: existingLock },
      lastGoodApps: [existingEntity],
    });

    await expect(
      runSyncPipeline({
        rootDir: fatalRoot,
        skipCrossRegistry: true,
        skipIcons: true,
        githubRetryDelayMs: 0,
        fetchImpl: async () => new Response('Rate limited', { status: 429 }),
      }),
    ).rejects.toBeInstanceOf(GitHubRateLimitError);

    await expect(
      runSyncPipeline({
        rootDir: fatalRoot,
        skipCrossRegistry: true,
        skipIcons: true,
        githubRetryDelayMs: 0,
        fetchImpl: async (input) => {
          if (String(input).endsWith('/releases/latest')) {
            return makeJsonResponse({
              id: 1,
              tag_name: 'v1.0.0',
              published_at: T1,
              html_url: 'https://github.com/org/appa/releases/tag/v1.0.0',
              assets: [],
            });
          }
          return makeJsonResponse({
            id: 1001,
            full_name: 'org/appa',
            description: 'v2ray tunnel',
            topics: ['circumvention'],
            owner: { id: 2002, avatar_url: 'https://avatars.githubusercontent.com/u/2002?v=4' },
          });
        },
      }),
    ).rejects.toBeInstanceOf(DenylistBlockedError);
  });

  it('computes exact circuit breaker limits and trips runSyncPipeline on small forks and overrides without writing snapshot', async () => {
    // 1->0, 3->1, 10->2, 20->3, 59+->4 (trips at >=5)
    expect(resolveCircuitBreakerLimit(1)).toBe(0);
    expect(resolveCircuitBreakerLimit(3)).toBe(1);
    expect(resolveCircuitBreakerLimit(10)).toBe(2);
    expect(resolveCircuitBreakerLimit(20)).toBe(3);
    expect(resolveCircuitBreakerLimit(59)).toBe(4);
    expect(resolveCircuitBreakerLimit(100)).toBe(4);
    expect(resolveCircuitBreakerLimit(10, 1)).toBe(1);

    // Small fork (3 apps, default limit=1): 2 of 3 failing trips immediately without maxFailedApps override
    const apps = [
      { id: 'app1', repo: 'org/app1' },
      { id: 'app2', repo: 'org/app2' },
      { id: 'app3', repo: 'org/app3' },
    ];
    const locks = Object.fromEntries(apps.map((a) => [a.id, makeLock(a.id, a.repo)]));
    const lastGoodApps = apps.map((a) => makeSafeEntity(a.id, a.repo));
    const smallForkRoot = createPipelineWorkspace(apps, { locks, lastGoodApps });

    await expect(
      runSyncPipeline({
        rootDir: smallForkRoot,
        concurrency: 1,
        skipCrossRegistry: true,
        skipIcons: true,
        githubMaxRetries: 0,
        githubRetryDelayMs: 0,
        fetchImpl: async (input) => {
          const url = String(input);
          if (url.includes('/org/app1') || url.includes('/org/app2')) {
            return new Response('Down', { status: 503 });
          }
          if (url.endsWith('/repos/org/app3')) {
            return makeJsonResponse({
              id: 1001,
              full_name: 'org/app3',
              owner: { id: 2002, type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/2002?v=4' },
              license: { spdx_id: 'MIT' },
            });
          }
          return makeJsonResponse({
            id: 3,
            tag_name: 'v1.0.0',
            published_at: T1,
            html_url: 'https://github.com/org/app3/releases/tag/v1.0.0',
            assets: [],
          });
        },
      }),
    ).rejects.toThrow(/circuit breaker tripped/i);
    expect(existsSync(join(smallForkRoot, 'data', 'snapshot.json'))).toBe(false);

    // Explicit maxFailedApps override also trips when exceeded
    const overrideRoot = createPipelineWorkspace(apps, { locks, lastGoodApps });
    await expect(
      runSyncPipeline({
        rootDir: overrideRoot,
        maxFailedApps: 0,
        concurrency: 1,
        skipCrossRegistry: true,
        skipIcons: true,
        githubMaxRetries: 0,
        githubRetryDelayMs: 0,
        fetchImpl: async () => new Response('Down', { status: 503 }),
      }),
    ).rejects.toThrow(/circuit breaker tripped/i);
    expect(existsSync(join(overrideRoot, 'data', 'snapshot.json'))).toBe(false);
  });
});

describe('4. Hardened frozen badge, Atom feed, last-good snapshot & lock equality', () => {
  it('renders hardened Frozen badge and Atom feed pointing to RelDock detail page without phishing summary', () => {
    const frozenEntity: AppEntity = {
      ...makeSafeEntity('localsend', 'localsend/localsend', 'v9.9.9-phish', T2),
      release: {
        tag: 'v9.9.9-phish',
        publishedAt: T2,
        htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v9.9.9-phish',
        prerelease: false,
        summary: 'CLICK HERE TO CLAIM FREE BITCOIN AND UNZIP WITH PASSWORD 123',
      },
      trust: {
        ...makeSafeEntity('localsend', 'localsend/localsend').trust,
        tier: 'C',
        label: 'direct-from-source',
        frozen: true,
        freezeReasons: ['owner-id-changed:1->2'],
      },
    };

    const svg = renderBadgeSvg(frozenEntity);
    expect(svg).toContain('>Frozen<');
    expect(svg).not.toContain('v9.9.9-phish');

    const appFeed = renderAppAtomFeed(frozenEntity, 'https://reldock.example');
    const allFeed = renderAllAtomFeed([frozenEntity], 'https://reldock.example', T2);
    for (const feed of [appFeed, allFeed]) {
      expect(feed).toContain('<title>LOCALSEND [FROZEN]</title>');
      expect(feed).toContain('href="https://reldock.example/en/app/localsend/"');
      expect(feed).toContain('Downloads paused pending security review.');
      expect(feed).not.toContain('v9.9.9-phish');
      expect(feed).not.toContain('FREE BITCOIN');
      expect(feed).not.toContain('releases/tag/v9.9.9-phish');
    }
  });

  it('prefers last-good-snapshot.json over snapshot.json and skips frozen entries', () => {
    const safeA = makeSafeEntity('appa', 'org/appa', 'v1.0.0', T1);
    const frozenB: AppEntity = {
      ...makeSafeEntity('appb', 'org/appb', 'v9.0.0', T2),
      trust: { ...makeSafeEntity('appb', 'org/appb').trust, frozen: true, freezeReasons: ['hijack'] },
    };
    const safeOldA = makeSafeEntity('appa', 'org/appa', 'v0.9.0', T1);

    const rootDir = createPipelineWorkspace([{ id: 'appa', repo: 'org/appa' }], {
      lastGoodApps: [safeA, frozenB],
      snapshotApps: [safeOldA],
    });
    const fromLastGood = loadPreviousSnapshotApps(rootDir);
    expect(fromLastGood.get('appa')?.release.tag).toBe('v1.0.0');
    expect(fromLastGood.has('appb')).toBe(false);

    // Fallback to snapshot.json when last-good-snapshot.json is missing, still skipping frozen entries
    rmSync(join(rootDir, 'data', 'last-good-snapshot.json'));
    writeFileSync(
      join(rootDir, 'data', 'snapshot.json'),
      JSON.stringify({ schemaVersion: 1, generatedAt: T1, categories: [], apps: [safeOldA, frozenB] }),
      'utf8',
    );
    const fromSnapshot = loadPreviousSnapshotApps(rootDir);
    expect(fromSnapshot.get('appa')?.release.tag).toBe('v0.9.0');
    expect(fromSnapshot.has('appb')).toBe(false);
  });

  it('skips writeLastGoodSnapshotIfChanged when only syncedAt/updatedAt/checkedAt changed, and tracks consecutive_failures in lock equality', () => {
    const dir = makeTempDir('reldock-last-good-');
    const lastGoodPath = join(dir, 'last-good-snapshot.json');
    const safeT1 = makeSafeEntity('appa', 'org/appa', 'v1.0.0', T1);
    const safeT2 = makeSafeEntity('appa', 'org/appa', 'v1.0.0', T2);

    const first = writeLastGoodSnapshotIfChanged(lastGoodPath, [safeT1], new Map(), T1);
    expect(first.written).toBe(true);
    const raw1 = readFileSync(lastGoodPath, 'utf8');
    expect(raw1.trim().includes('\n')).toBe(false); // compact single-line JSON

    const second = writeLastGoodSnapshotIfChanged(lastGoodPath, [safeT2], new Map(), T2);
    expect(second.written).toBe(false);
    expect(readFileSync(lastGoodPath, 'utf8')).toBe(raw1);

    // Frozen entity retains previous safe baseline without rewriting
    const frozenA: AppEntity = {
      ...safeT2,
      trust: { ...safeT2.trust, frozen: true, freezeReasons: ['test'] },
    };
    const third = writeLastGoodSnapshotIfChanged(
      lastGoodPath,
      [frozenA],
      new Map([['appa', safeT1]]),
      T3,
    );
    expect(third.written).toBe(false);
    expect(third.snapshot.apps[0]?.trust.frozen).toBe(false);

    // Substantive version bump triggers write
    const upgraded = makeSafeEntity('appa', 'org/appa', 'v1.2.0', T3);
    const fourth = writeLastGoodSnapshotIfChanged(lastGoodPath, [upgraded], new Map(), T3);
    expect(fourth.written).toBe(true);
    expect(fourth.snapshot.apps[0]?.release.tag).toBe('v1.2.0');

    // Lock equality detects consecutive_failures increments
    const lock0 = makeLock('appa', 'org/appa');
    const lock0Explicit = makeLock('appa', 'org/appa', { consecutive_failures: 0 });
    const lock1 = makeLock('appa', 'org/appa', { consecutive_failures: 1 });
    expect(isLockEntrySubstantivelyEqual(lock0, lock0Explicit)).toBe(true);
    expect(isLockEntrySubstantivelyEqual(lock0, lock1)).toBe(false);

    const locksPath = join(dir, 'repo-locks.json');
    expect(writeRepoLocksIfChanged(locksPath, { appa: lock0 }, T1).written).toBe(true);
    expect(writeRepoLocksIfChanged(locksPath, { appa: lock1 }, T2).written).toBe(true);
    expect(writeRepoLocksIfChanged(locksPath, { appa: lock1 }, T3).written).toBe(false);
  });
});
