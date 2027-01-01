import { describe, expect, it } from 'vitest';
import {
  AlternativeNameSchema,
  AppEntitySchema,
  AppRegistryEntrySchema,
  AppRegistryListSchema,
  CatalogMinSchema,
  CategoriesSchema,
  CollectionEntrySchema,
  CollectionsSchema,
  CrossRegistryCheckSchema,
  DenylistSchema,
  LatestVersionsSchema,
  ReleaseAssetMatchSchema,
  RepoLockStateSchema,
  ShareStackPayloadSchema,
  TrustSignalsSchema,
  UbundleV2Schema,
  extractSha256FromDigest,
} from '../src/index.js';

const SAMPLE_SHA256 = 'a'.repeat(64);
const SAMPLE_DIGEST = `sha256:${SAMPLE_SHA256}`;
const SAMPLE_TIME = '2026-03-01T12:00:00Z';

describe('packages/schema contracts', () => {
  it('extracts lowercase sha256 from GitHub digest strings', () => {
    expect(extractSha256FromDigest(`sha256:${'A'.repeat(64)}`)).toBe(SAMPLE_SHA256);
    expect(extractSha256FromDigest(null)).toBeNull();
    expect(extractSha256FromDigest('invalid')).toBeNull();
  });

  it('validates AppRegistryEntrySchema and enforces unique id/repo in lists', () => {
    const entry = {
      id: 'localsend',
      repo: 'localsend/localsend',
      name: 'LocalSend',
      categories: ['file-transfer', 'productivity'],
      i18n: {
        en: 'Free, open-source AirDrop alternative over local Wi-Fi.',
        zh: '免费开源的跨平台局域网文件互传工具。',
      },
      ecosystems: {
        homebrewCask: 'localsend',
        winget: 'LocalSend.LocalSend',
        scoop: 'extras/localsend',
        flathub: 'org.localsend.localsend_app',
        fdroid: 'org.localsend.localsend_app',
      },
      licenseOverride: 'MIT',
      notes: {
        macos: '未公证时可在系统设置 -> 隐私与安全性中放行。',
      },
      assetOverrides: {
        android: '.*arm64.*\\.apk$',
      },
    };

    expect(AppRegistryEntrySchema.parse(entry).id).toBe('localsend');
    expect(AppRegistryListSchema.safeParse([entry, entry]).success).toBe(false);

    const invalidRegex = { ...entry, assetOverrides: { android: '[unclosed(' } };
    expect(AppRegistryEntrySchema.safeParse(invalidRegex).success).toBe(false);

    const validIconUrls = [
      'https://raw.githubusercontent.com/microsoft/PowerToys/main/doc/images/icons/PowerToys%20icon/PNG/PowerToysAppList.targetsize-256.png',
      'https://avatars.githubusercontent.com/u/112640262?v=4',
      'https://github.com/localsend/localsend/raw/main/icon.png',
      'https://objects.githubusercontent.com/some/icon.png',
      'https://dl.flathub.org/media/org/localsend/icon.png',
      'https://flathub.org/api/v2/appstream/org.localsend.localsend_app',
      'https://f-droid.org/repo/org.localsend.localsend_app/en-US/icon.png',
    ];
    for (const iconUrl of validIconUrls) {
      expect(AppRegistryEntrySchema.safeParse({ ...entry, iconUrl }).success).toBe(true);
    }

    const invalidIconUrls = [
      'http://raw.githubusercontent.com/org/repo/main/icon.png',
      'https://evil.example/icon.png',
      'https://cdn.flathub.org/icon.png',
      'https://sub.f-droid.org/repo/icon.png',
      'https://user:pass@github.com/org/repo/icon.png',
      'javascript:alert(1)',
    ];
    for (const iconUrl of invalidIconUrls) {
      expect(AppRegistryEntrySchema.safeParse({ ...entry, iconUrl }).success).toBe(false);
    }
  });

  it('validates CategoriesSchema and DenylistSchema', () => {
    const categories = [
      { id: 'file-transfer', en: 'File Transfer', zh: '文件互传' },
      { id: 'productivity', en: 'Productivity', zh: '效率办公' },
    ];
    expect(CategoriesSchema.parse(categories)).toHaveLength(2);
    expect(CategoriesSchema.safeParse([categories[0], categories[0]]).success).toBe(false);

    const denylist = {
      blockedKeywords: ['v2ray', 'clash', 'crack', 'keygen'],
      blockedTopics: ['proxy-client', 'piracy'],
      blockedRepos: ['example/bad-repo'],
    };
    expect(DenylistSchema.parse(denylist).blockedKeywords).toContain('v2ray');
  });

  it('validates ReleaseAssetMatchSchema, TrustSignalsSchema, AppEntitySchema, CatalogMinSchema, LatestVersionsSchema', () => {
    const asset = ReleaseAssetMatchSchema.parse({
      name: 'LocalSend-1.17.0-macos.dmg',
      downloadUrl: 'https://github.com/localsend/localsend/releases/download/v1.17.0/LocalSend-1.17.0-macos.dmg',
      size: 25_000_000,
      os: 'macos',
      arch: 'universal',
      format: 'dmg',
      installMode: 'installer',
      score: 0.9,
      recommended: true,
      matchedBy: 'heuristic',
      sha256: SAMPLE_SHA256,
      digest: SAMPLE_DIGEST,
      reasons: ['format:dmg(+0.55)', 'arch:inferred-universal(+0.30)'],
    });

    const trust = TrustSignalsSchema.parse({
      tier: 'A',
      label: 'cross-registry-verified',
      repoPinned: true,
      hasDigest: true,
      immutableRelease: true,
      hasAttestation: true,
      flathubVerified: true,
      fdroidListed: true,
      crossRegistry: [
        {
          source: 'homebrew-cask',
          status: 'verified',
          upstreamVersion: '1.17.0',
          upstreamSha256: SAMPLE_SHA256,
          checkedAt: SAMPLE_TIME,
        },
      ],
      frozen: false,
      freezeReasons: [],
    });

    const appEntity = AppEntitySchema.parse({
      schemaVersion: 1,
      id: 'localsend',
      repo: 'localsend/localsend',
      repoDatabaseId: 526417811,
      ownerId: 112640262,
      name: 'LocalSend',
      categories: ['file-transfer'],
      i18n: { en: 'Local Wi-Fi transfer', zh: '局域网互传' },
      license: { spdxId: 'MIT', osiApproved: true },
      platforms: ['macos'],
      ecosystems: { homebrewCask: 'localsend' },
      notes: {},
      release: {
        tag: 'v1.17.0',
        publishedAt: SAMPLE_TIME,
        htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.17.0',
        summary: 'a'.repeat(6000),
      },
      assets: [asset],
      assetGroups: [{ os: 'macos', arch: 'universal', recommended: asset, alternatives: [] }],
      trust,
      syncedAt: SAMPLE_TIME,
    });
    expect(appEntity.repoDatabaseId).toBe(526417811);
    expect(appEntity.release.summary).toHaveLength(6000);
    expect(
      AppEntitySchema.safeParse({
        ...appEntity,
        release: { ...appEntity.release, summary: 'a'.repeat(6001) },
      }).success,
    ).toBe(false);

    const catalogMin = CatalogMinSchema.parse({
      schemaVersion: 1,
      generatedAt: SAMPLE_TIME,
      categories: [{ id: 'file-transfer', en: 'File Transfer', zh: '文件互传' }],
      apps: [
        {
          id: 'localsend',
          name: 'LocalSend',
          repo: 'localsend/localsend',
          categories: ['file-transfer'],
          i18n: { en: 'Local Wi-Fi transfer', zh: '局域网互传' },
          platforms: ['macos'],
          latestTag: 'v1.17.0',
          publishedAt: SAMPLE_TIME,
          trustTier: 'A',
          frozen: false,
        },
      ],
    });
    expect(catalogMin.apps).toHaveLength(1);

    const latestVersions = LatestVersionsSchema.parse({
      localsend: {
        tag: 'v1.17.0',
        publishedAt: SAMPLE_TIME,
        url: 'https://github.com/localsend/localsend/releases/tag/v1.17.0',
      },
    });
    expect(latestVersions.localsend?.tag).toBe('v1.17.0');
  });

  it('validates RepoLockStateSchema with immutable repository_id + owner_id pinning', () => {
    const lock = RepoLockStateSchema.parse({
      schema_version: 1,
      updated_at: SAMPLE_TIME,
      repos: {
        localsend: {
          repository_id: 526417811,
          owner_id: 112640262,
          repo: 'localsend/localsend',
          last_tag: 'v1.17.0',
          last_published_at: SAMPLE_TIME,
          asset_digests: { 'LocalSend-1.17.0-macos.dmg': SAMPLE_DIGEST },
          asset_sizes: { 'LocalSend-1.17.0-macos.dmg': 25_000_000 },
          frozen: false,
          freeze_reasons: [],
          locked_at: SAMPLE_TIME,
        },
      },
    });
    expect(lock.repos.localsend?.owner_id).toBe(112640262);
    expect(lock.repos.localsend?.consecutive_failures).toBeUndefined();

    const withFailures = RepoLockStateSchema.parse({
      ...lock,
      repos: {
        localsend: { ...lock.repos.localsend!, consecutive_failures: 3 },
      },
    });
    expect(withFailures.repos.localsend?.consecutive_failures).toBe(3);

    expect(
      RepoLockStateSchema.safeParse({
        ...lock,
        repos: {
          localsend: { ...lock.repos.localsend!, consecutive_failures: -1 },
        },
      }).success,
    ).toBe(false);
    expect(
      RepoLockStateSchema.safeParse({
        ...lock,
        repos: {
          localsend: { ...lock.repos.localsend!, consecutive_failures: 1.5 },
        },
      }).success,
    ).toBe(false);
  });

  it('hard-locks UbundleV2Schema against SkipHashCheck=true and CustomParameters injection', () => {
    const safeBundle = {
      export_version: 2,
      packages: [
        {
          Id: 'LocalSend.LocalSend',
          Name: 'LocalSend',
          Version: '1.17.0',
          Source: 'winget',
          ManagerName: 'Winget',
          InstallationOptions: {
            SkipHashCheck: false,
            CustomParameters: [],
          },
        },
      ],
      incompatible_packages_info: '',
      incompatible_packages: [],
    };
    expect(UbundleV2Schema.parse(safeBundle).export_version).toBe(2);

    const unsafeSkipHash = structuredClone(safeBundle);
    (unsafeSkipHash.packages[0]!.InstallationOptions as Record<string, unknown>).SkipHashCheck = true;
    expect(UbundleV2Schema.safeParse(unsafeSkipHash).success).toBe(false);

    const unsafeParams = structuredClone(safeBundle);
    (unsafeParams.packages[0]!.InstallationOptions as Record<string, unknown>).CustomParameters = [
      '--override',
      'calc.exe',
    ];
    expect(UbundleV2Schema.safeParse(unsafeParams).success).toBe(false);

    const unsafeVersion = { ...safeBundle, export_version: 1 };
    expect(UbundleV2Schema.safeParse(unsafeVersion).success).toBe(false);
  });

  it('enforces ShareStackPayloadSchema safety against HTML or unknown keys', () => {
    expect(
      ShareStackPayloadSchema.parse({ v: 1, title: 'My Dev Setup', ids: ['localsend', 'zed'] }).ids,
    ).toEqual(['localsend', 'zed']);

    expect(
      ShareStackPayloadSchema.safeParse({
        v: 1,
        title: '<script>alert(1)</script>',
        ids: ['localsend'],
      }).success,
    ).toBe(false);

    expect(
      ShareStackPayloadSchema.safeParse({
        v: 1,
        ids: ['localsend'],
        customUrl: 'https://evil.example/payload.ps1',
      }).success,
    ).toBe(false);
  });

  it('validates AlternativeNameSchema and alternativesTo bounds and XSS/quote rejection', () => {
    expect(AlternativeNameSchema.parse('  Postman  ')).toBe('Postman');
    expect(AlternativeNameSchema.parse('向日葵')).toBe('向日葵');

    const badNames = [
      '',
      '   ',
      'a'.repeat(41),
      '<script>alert(1)</script>',
      'AirDrop>',
      'Postman"foo',
      "Postman'foo",
      'Postman`foo',
    ];
    for (const bad of badNames) {
      expect(AlternativeNameSchema.safeParse(bad).success).toBe(false);
    }

    const baseEntry = {
      id: 'bruno',
      repo: 'usebruno/bruno',
      name: 'Bruno',
      categories: ['developer-tools'],
      i18n: { en: 'Offline API client.', zh: '本地接口调试工具。' },
    };
    expect(
      AppRegistryEntrySchema.parse({
        ...baseEntry,
        alternativesTo: ['Postman', 'Insomnia', 'Apifox', 'Hoppscotch', 'Paw'],
      }).alternativesTo,
    ).toHaveLength(5);

    expect(
      AppRegistryEntrySchema.safeParse({
        ...baseEntry,
        alternativesTo: ['One', 'Two', 'Three', 'Four', 'Five', 'Six'],
      }).success,
    ).toBe(false);

    expect(
      AppRegistryEntrySchema.safeParse({
        ...baseEntry,
        alternativesTo: ['Postman', '<b>bad</b>'],
      }).success,
    ).toBe(false);
  });

  it('validates CollectionsSchema (empty allowed, unique ids, strict fields, app count bounds)', () => {
    expect(CollectionsSchema.parse([])).toEqual([]);

    const pack = {
      id: 'new-pc-essentials',
      name: { zh: '新机基础包', en: 'New PC Essentials' },
      description: { zh: '新电脑一步配齐常用开源工具。', en: 'Everyday open-source setup.' },
      apps: ['localsend', 'peazip'],
    };
    expect(CollectionEntrySchema.parse(pack).apps).toEqual(['localsend', 'peazip']);
    expect(CollectionsSchema.parse([pack])).toHaveLength(1);

    // Duplicate collection id rejected
    expect(CollectionsSchema.safeParse([pack, pack]).success).toBe(false);
    // Strict mode rejects unknown keys
    expect(CollectionEntrySchema.safeParse({ ...pack, extra: true }).success).toBe(false);
    // Empty apps array or > 20 apps rejected
    expect(CollectionEntrySchema.safeParse({ ...pack, apps: [] }).success).toBe(false);
    expect(
      CollectionEntrySchema.safeParse({
        ...pack,
        apps: Array.from({ length: 21 }, (_, i) => `app-${i}`),
      }).success,
    ).toBe(false);

    // CatalogMinSchema accepts optional collections & alternativesTo
    const catalog = CatalogMinSchema.parse({
      schemaVersion: 1,
      generatedAt: SAMPLE_TIME,
      categories: [{ id: 'utilities', en: 'Utilities', zh: '实用工具' }],
      collections: [pack],
      apps: [
        {
          id: 'localsend',
          name: 'LocalSend',
          repo: 'localsend/localsend',
          categories: ['utilities'],
          i18n: { en: 'LAN transfer', zh: '局域网互传' },
          alternativesTo: ['AirDrop', '隔空投送'],
          platforms: ['macos'],
          latestTag: 'v1.17.0',
          publishedAt: SAMPLE_TIME,
          trustTier: 'A',
          frozen: false,
        },
      ],
    });
    expect(catalog.collections).toHaveLength(1);
    expect(catalog.apps[0]?.alternativesTo).toEqual(['AirDrop', '隔空投送']);
  });

  it('validates CrossRegistryCheckSchema optional verifiedAssetNames & verifiedPlatforms (backward-compatible)', () => {
    const legacy = CrossRegistryCheckSchema.parse({
      source: 'homebrew-cask',
      status: 'verified',
      upstreamVersion: '1.17.0',
      upstreamSha256: SAMPLE_SHA256,
      checkedAt: SAMPLE_TIME,
    });
    expect(legacy.verifiedAssetNames).toBeUndefined();
    expect(legacy.verifiedPlatforms).toBeUndefined();

    const detailed = CrossRegistryCheckSchema.parse({
      source: 'homebrew-cask',
      status: 'verified',
      upstreamVersion: '1.17.0',
      upstreamSha256: SAMPLE_SHA256,
      verifiedAssetNames: ['LocalSend-1.17.0-macos-arm64.dmg', 'LocalSend-1.17.0-macos-x64.dmg'],
      verifiedPlatforms: ['macos'],
      checkedAt: SAMPLE_TIME,
    });
    expect(detailed.verifiedAssetNames).toEqual([
      'LocalSend-1.17.0-macos-arm64.dmg',
      'LocalSend-1.17.0-macos-x64.dmg',
    ]);
    expect(detailed.verifiedPlatforms).toEqual(['macos']);

    expect(
      CrossRegistryCheckSchema.safeParse({
        source: 'homebrew-cask',
        status: 'verified',
        verifiedAssetNames: ['   '],
      }).success,
    ).toBe(false);
    expect(
      CrossRegistryCheckSchema.safeParse({
        source: 'homebrew-cask',
        status: 'verified',
        verifiedPlatforms: ['freebsd'],
      }).success,
    ).toBe(false);
  });
});
