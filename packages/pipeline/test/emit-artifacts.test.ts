import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AppEntitySchema,
  CatalogMinSchema,
  LatestVersionsSchema,
  RepoLockStateSchema,
  type AppEntity,
  type CategoryEntry,
  type RepoLockEntry,
} from '@reldock/schema';
import { emitAllArtifacts, resolveSiteBaseUrl } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const NOW = '2026-04-01T12:00:00Z';
const SHA = 'c'.repeat(64);

const CATEGORIES: CategoryEntry[] = [
  { id: 'file-transfer', en: 'File Transfer', zh: '文件互传' },
];

const ENTITY: AppEntity = {
  schemaVersion: 1,
  id: 'localsend',
  repo: 'localsend/localsend',
  repoDatabaseId: 526417811,
  ownerId: 112640262,
  name: 'LocalSend & Friends <Test>',
  categories: ['file-transfer'],
  i18n: { en: 'Fast LAN transfer & sharing.', zh: '局域网高速互传。' },
  license: { spdxId: 'MIT', osiApproved: true },
  iconPath: 'icons/localsend.webp',
  platforms: ['macos'],
  ecosystems: { homebrewCask: 'localsend' },
  notes: {},
  release: {
    tag: 'v1.17.0',
    publishedAt: NOW,
    htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.17.0',
    prerelease: false,
    summary: 'Bug fixes & stability.',
  },
  assets: [
    {
      name: 'LocalSend-1.17.0.dmg',
      downloadUrl: 'https://github.com/localsend/localsend/releases/download/v1.17.0/LocalSend-1.17.0.dmg',
      size: 25_000_000,
      os: 'macos',
      arch: 'universal',
      format: 'dmg',
      installMode: 'installer',
      score: 0.95,
      recommended: true,
      matchedBy: 'heuristic',
      sha256: SHA,
      digest: `sha256:${SHA}`,
      reasons: ['format:dmg(+0.55)'],
    },
  ],
  assetGroups: [
    {
      os: 'macos',
      arch: 'universal',
      recommended: {
        name: 'LocalSend-1.17.0.dmg',
        downloadUrl: 'https://github.com/localsend/localsend/releases/download/v1.17.0/LocalSend-1.17.0.dmg',
        size: 25_000_000,
        os: 'macos',
        arch: 'universal',
        format: 'dmg',
        installMode: 'installer',
        score: 0.95,
        recommended: true,
        matchedBy: 'heuristic',
        sha256: SHA,
        digest: `sha256:${SHA}`,
        reasons: ['format:dmg(+0.55)'],
      },
      alternatives: [],
    },
  ],
  trust: {
    tier: 'A',
    label: 'cross-registry-verified',
    repoPinned: true,
    hasDigest: true,
    immutableRelease: false,
    hasAttestation: false,
    flathubVerified: false,
    fdroidListed: true,
    crossRegistry: [
      { source: 'homebrew-cask', status: 'verified', upstreamVersion: '1.17.0', upstreamSha256: SHA, checkedAt: NOW },
    ],
    frozen: false,
    freezeReasons: [],
  },
  syncedAt: NOW,
};

const LOCK: RepoLockEntry = {
  repository_id: 526417811,
  owner_id: 112640262,
  repo: 'localsend/localsend',
  last_tag: 'v1.17.0',
  last_published_at: NOW,
  asset_digests: { 'LocalSend-1.17.0.dmg': `sha256:${SHA}` },
  asset_sizes: { 'target:macos:universal': 25_000_000 },
  frozen: false,
  freeze_reasons: [],
  locked_at: NOW,
};

describe('emit-artifacts (JSON, SVG badges, Atom XML, snapshot & lock state)', () => {
  it('writes schema-valid API files, escaped SVG/XML, and prunes stale files', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'reldock-emit-'));
    tempDirs.push(rootDir);

    const staleDir = join(rootDir, 'apps', 'web', 'public', 'api', 'v1', 'apps');
    mkdirSync(staleDir, { recursive: true });
    writeFileSync(join(staleDir, 'removed-app.json'), '{}', 'utf8');

    const { emit } = emitAllArtifacts({
      rootDir,
      generatedAt: NOW,
      categories: CATEGORIES,
      entities: [ENTITY],
      locks: { localsend: LOCK },
      stats: {
        total: 1,
        frozen: 0,
        tierA: 1,
        tierB: 0,
        tierC: 0,
        crossRegistryVerified: 1,
        crossRegistryPending: 0,
        crossRegistryUnavailable: 0,
        crossRegistryMismatch: 0,
        iconsFetched: 1,
        iconsFallback: 0,
        unusedOverrideCount: 0,
      },
    });

    expect(existsSync(join(staleDir, 'removed-app.json'))).toBe(false);
    expect(emit.latestVersionsGzipBytes).toBeLessThan(5120);

    const catalog = CatalogMinSchema.parse(
      JSON.parse(readFileSync(join(emit.apiDir, 'catalog.min.json'), 'utf8')),
    );
    expect(catalog.apps[0]?.id).toBe('localsend');

    const latest = LatestVersionsSchema.parse(
      JSON.parse(readFileSync(join(emit.apiDir, 'latest-versions.json'), 'utf8')),
    );
    expect(latest.localsend?.tag).toBe('v1.17.0');

    const appJson = AppEntitySchema.parse(
      JSON.parse(readFileSync(join(emit.apiDir, 'apps', 'localsend.json'), 'utf8')),
    );
    expect(appJson.trust.tier).toBe('A');

    const locks = RepoLockStateSchema.parse(JSON.parse(readFileSync(emit.locksPath, 'utf8')));
    expect(locks.repos.localsend?.repository_id).toBe(526417811);

    const badgeSvg = readFileSync(join(emit.apiDir, 'badges', 'localsend.svg'), 'utf8');
    expect(badgeSvg).toContain('<svg ');
    expect(badgeSvg).toContain('v1.17.0');
    expect(badgeSvg).toContain('&amp; Friends &lt;Test&gt;');
    expect(badgeSvg).not.toContain('<script');

    const appFeed = readFileSync(join(emit.apiDir, 'feeds', 'localsend.xml'), 'utf8');
    const allFeed = readFileSync(join(emit.apiDir, 'feeds', 'all.xml'), 'utf8');
    expect(appFeed).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(appFeed).toContain('&amp; Friends &lt;Test&gt;');
    expect(appFeed).not.toContain('reldock.github.io');
    expect(allFeed).toContain('RelDock — All Tracked Releases');
  });

  it('parameterizes feed URLs from RELDOCK_SITE and RELDOCK_BASE without hardcoding', () => {
    expect(resolveSiteBaseUrl({ site: 'https://user.github.io', base: '/reldock/' })).toBe(
      'https://user.github.io/reldock',
    );
    expect(resolveSiteBaseUrl({ site: 'https://apps.example.com/', base: '/' })).toBe(
      'https://apps.example.com',
    );

    const prevSite = process.env.RELDOCK_SITE;
    const prevBase = process.env.RELDOCK_BASE;
    process.env.RELDOCK_SITE = 'https://forker.github.io';
    process.env.RELDOCK_BASE = '/my-dock/';
    try {
      const rootDir = mkdtempSync(join(tmpdir(), 'reldock-env-'));
      tempDirs.push(rootDir);
      const { emit } = emitAllArtifacts({
        rootDir,
        generatedAt: NOW,
        categories: CATEGORIES,
        entities: [ENTITY],
        locks: { localsend: LOCK },
        stats: {
          total: 1, frozen: 0, tierA: 1, tierB: 0, tierC: 0,
          crossRegistryVerified: 1, crossRegistryPending: 0, crossRegistryUnavailable: 0, crossRegistryMismatch: 0,
          iconsFetched: 1, iconsFallback: 0, unusedOverrideCount: 0,
        },
      });
      const feed = readFileSync(join(emit.apiDir, 'feeds', 'localsend.xml'), 'utf8');
      expect(feed).toContain('https://forker.github.io/my-dock/api/v1/feeds/localsend.xml');
      expect(feed).toContain('https://forker.github.io/my-dock/en/app/localsend/');
    } finally {
      if (prevSite === undefined) delete process.env.RELDOCK_SITE;
      else process.env.RELDOCK_SITE = prevSite;
      if (prevBase === undefined) delete process.env.RELDOCK_BASE;
      else process.env.RELDOCK_BASE = prevBase;
    }
  });

  it('preserves repo-locks.json timestamps verbatim when substantive lock state is unchanged', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'reldock-lock-idem-'));
    tempDirs.push(rootDir);
    const stats = {
      total: 1, frozen: 0, tierA: 1, tierB: 0, tierC: 0,
      crossRegistryVerified: 1, crossRegistryPending: 0, crossRegistryUnavailable: 0, crossRegistryMismatch: 0,
      iconsFetched: 1, iconsFallback: 0, unusedOverrideCount: 0,
    };

    const first = emitAllArtifacts({
      rootDir,
      generatedAt: '2026-04-01T12:00:00Z',
      categories: CATEGORIES,
      entities: [ENTITY],
      locks: { localsend: LOCK },
      stats,
    });
    const firstRaw = readFileSync(first.emit.locksPath, 'utf8');

    // Second run one day later with identical substantive lock state (even if locked_at differs)
    emitAllArtifacts({
      rootDir,
      generatedAt: '2026-04-02T12:00:00Z',
      categories: CATEGORIES,
      entities: [ENTITY],
      locks: { localsend: { ...LOCK, locked_at: '2026-04-02T12:00:00Z' } },
      stats,
    });
    const secondRaw = readFileSync(first.emit.locksPath, 'utf8');
    expect(secondRaw).toBe(firstRaw);

    // Third run with a substantive tag change MUST update updated_at and last_tag
    emitAllArtifacts({
      rootDir,
      generatedAt: '2026-04-03T12:00:00Z',
      categories: CATEGORIES,
      entities: [ENTITY],
      locks: { localsend: { ...LOCK, last_tag: 'v1.18.0', locked_at: '2026-04-03T12:00:00Z' } },
      stats,
    });
    const thirdParsed = RepoLockStateSchema.parse(JSON.parse(readFileSync(first.emit.locksPath, 'utf8')));
    expect(thirdParsed.updated_at).toBe('2026-04-03T12:00:00Z');
    expect(thirdParsed.repos.localsend?.last_tag).toBe('v1.18.0');
  });

  it('emits alternativesTo and collections into catalog.min.json and snapshot.json without altering latest-versions.json', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'reldock-emit-evo-'));
    tempDirs.push(rootDir);

    const entityWithAlts: AppEntity = {
      ...ENTITY,
      alternativesTo: ['AirDrop', '隔空投送', 'SHAREit'],
    };
    const collections = [
      {
        id: 'new-pc-essentials',
        name: { zh: '新机基础包', en: 'New PC Essentials' },
        description: { zh: '新电脑必备开源软件。', en: 'Essentials for a new PC.' },
        apps: ['localsend'],
      },
    ];

    const { emit, snapshot } = emitAllArtifacts({
      rootDir,
      generatedAt: NOW,
      categories: CATEGORIES,
      collections,
      entities: [entityWithAlts],
      locks: { localsend: LOCK },
      stats: {
        total: 1, frozen: 0, tierA: 1, tierB: 0, tierC: 0,
        crossRegistryVerified: 1, crossRegistryPending: 0, crossRegistryUnavailable: 0, crossRegistryMismatch: 0,
        iconsFetched: 1, iconsFallback: 0, unusedOverrideCount: 0,
      },
    });

    const catalog = CatalogMinSchema.parse(
      JSON.parse(readFileSync(join(emit.apiDir, 'catalog.min.json'), 'utf8')),
    );
    expect(catalog.apps[0]?.alternativesTo).toEqual(['AirDrop', '隔空投送', 'SHAREit']);
    expect(catalog.collections).toEqual(collections);

    const appJson = AppEntitySchema.parse(
      JSON.parse(readFileSync(join(emit.apiDir, 'apps', 'localsend.json'), 'utf8')),
    );
    expect(appJson.alternativesTo).toEqual(['AirDrop', '隔空投送', 'SHAREit']);
    expect(snapshot.collections).toEqual(collections);

    const latestRaw = JSON.parse(readFileSync(join(emit.apiDir, 'latest-versions.json'), 'utf8')) as Record<string, unknown>;
    expect(Object.keys(latestRaw)).toEqual(['localsend']);
    expect(Object.keys(latestRaw.localsend as Record<string, unknown>).sort()).toEqual([
      'publishedAt',
      'tag',
      'url',
    ]);
  });
});
