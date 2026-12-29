import type { AppEntity } from '@reldock/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAppDetailCache, fetchAppDetail, resolvePeekModel } from '../src/lib/peek-client';
import { buildPlatformDownloadRows, formatPackageFormat } from '../src/lib/platform-downloads';
import {
  filterQuickAddApps,
  mergeCollectionApps,
  type StackCatalogApp,
} from '../src/lib/stack-catalog';

const SAMPLE_CATALOG: StackCatalogApp[] = [
  {
    id: 'localsend',
    name: 'LocalSend',
    repo: 'localsend/localsend',
    i18n: { zh: '局域网文件互传工具，AirDrop 平替', en: 'Send files over local Wi-Fi' },
    latestTag: 'v1.19.1',
    publishedAt: '2026-12-12T00:00:00Z',
    releaseUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1',
    frozen: false,
    iconUrl: '/RelDock/icons/localsend.webp',
    detailUrl: '/RelDock/zh/app/localsend/',
    platforms: ['macos', 'windows', 'android', 'linux'],
    ecosystems: { homebrewCask: 'localsend' },
    release: { tag: 'v1.19.1', htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1' },
    assets: [],
  },
  {
    id: 'notesnook',
    name: 'Notesnook',
    repo: 'streetwriters/notesnook',
    i18n: { zh: '端到端加密的开源跨端笔记软件', en: 'End-to-end encrypted private note taking' },
    latestTag: 'v3.0.0',
    publishedAt: '2026-12-10T00:00:00Z',
    releaseUrl: 'https://github.com/streetwriters/notesnook/releases/tag/v3.0.0',
    frozen: false,
    iconUrl: '/RelDock/icons/notesnook.webp',
    detailUrl: '/RelDock/zh/app/notesnook/',
    platforms: ['macos', 'windows', 'android', 'linux'],
    ecosystems: {},
    release: { tag: 'v3.0.0', htmlUrl: 'https://github.com/streetwriters/notesnook/releases/tag/v3.0.0' },
    assets: [],
  },
];

const SAMPLE_ENTITY: AppEntity = {
  schemaVersion: 1,
  id: 'localsend',
  repo: 'localsend/localsend',
  repoDatabaseId: 578822531,
  ownerId: 120677616,
  name: 'LocalSend',
  categories: ['file-transfer'],
  i18n: { zh: '局域网文件互传', en: 'Local Wi-Fi file sharing' },
  license: { spdxId: 'Apache-2.0', osiApproved: true },
  iconPath: 'icons/localsend.webp',
  platforms: ['macos', 'windows', 'android', 'linux'],
  ecosystems: {
    homebrewCask: 'localsend',
    winget: 'LocalSend.LocalSend',
    flathub: 'org.localsend.localsend_app',
    fdroid: 'org.localsend.localsend_app',
  },
  notes: {
    macos: { zh: '系统设置放行', en: 'Allow in Privacy settings' },
  },
  release: {
    tag: 'v1.19.1',
    publishedAt: '2026-12-12T13:22:09Z',
    htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1',
    prerelease: false,
  },
  assets: [],
  assetGroups: [
    {
      os: 'macos',
      arch: 'universal',
      recommended: {
        name: 'LocalSend-1.19.1.dmg',
        downloadUrl: 'https://github.com/localsend/localsend/releases/download/v1.19.1/LocalSend-1.19.1.dmg',
        size: 52946666,
        os: 'macos',
        arch: 'universal',
        format: 'dmg',
        installMode: 'installer',
        score: 0.9,
        recommended: true,
        matchedBy: 'heuristic',
        sha256: 'a'.repeat(64),
        reasons: [],
      },
      alternatives: [],
    },
    {
      os: 'windows',
      arch: 'x64',
      recommended: {
        name: 'LocalSend-1.19.1-win-x64.exe',
        downloadUrl: 'https://github.com/localsend/localsend/releases/download/v1.19.1/LocalSend-1.19.1-win-x64.exe',
        size: 19942288,
        os: 'windows',
        arch: 'x64',
        format: 'exe',
        installMode: 'installer',
        score: 0.9,
        recommended: true,
        matchedBy: 'heuristic',
        sha256: 'b'.repeat(64),
        reasons: [],
      },
      alternatives: [],
    },
    {
      os: 'android',
      arch: 'arm64',
      recommended: {
        name: 'LocalSend-1.19.1-android-arm64v8.apk',
        downloadUrl: 'https://github.com/localsend/localsend/releases/download/v1.19.1/LocalSend-1.19.1-android-arm64v8.apk',
        size: 46890169,
        os: 'android',
        arch: 'arm64',
        format: 'apk',
        installMode: 'package',
        score: 0.85,
        recommended: true,
        matchedBy: 'heuristic',
        sha256: null,
        reasons: [],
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
    crossRegistry: [],
    frozen: false,
    freezeReasons: [],
  },
  syncedAt: '2026-12-29T00:00:00Z',
};

describe('filterQuickAddApps', () => {
  it('returns empty for blank query and matches name, id, zh and en descriptions', () => {
    expect(filterQuickAddApps(SAMPLE_CATALOG, '   ')).toEqual([]);
    expect(filterQuickAddApps(SAMPLE_CATALOG, 'airdrop').map((a) => a.id)).toEqual(['localsend']);
    expect(filterQuickAddApps(SAMPLE_CATALOG, 'encrypted note').map((a) => a.id)).toEqual(['notesnook']);
    expect(filterQuickAddApps(SAMPLE_CATALOG, '笔记').map((a) => a.id)).toEqual(['notesnook']);
  });

  it('matches alternativesTo keywords like Postman -> Bruno and 向日葵 -> RustDesk', () => {
    const catalogWithAlts: StackCatalogApp[] = [
      ...SAMPLE_CATALOG,
      {
        ...SAMPLE_CATALOG[0],
        id: 'bruno',
        name: 'Bruno',
        repo: 'usebruno/bruno',
        i18n: { zh: '本地接口调试工具', en: 'Offline API testing tool' },
        alternativesTo: ['Postman', 'Insomnia', 'Apifox'],
      },
      {
        ...SAMPLE_CATALOG[0],
        id: 'rustdesk',
        name: 'RustDesk',
        repo: 'rustdesk/rustdesk',
        i18n: { zh: '跨平台远程桌面工具', en: 'Open-source remote desktop app' },
        alternativesTo: ['TeamViewer', 'AnyDesk', '向日葵', 'ToDesk'],
      },
    ];
    expect(filterQuickAddApps(catalogWithAlts, 'Postman').map((a) => a.id)).toEqual(['bruno']);
    expect(filterQuickAddApps(catalogWithAlts, '向日葵').map((a) => a.id)).toEqual(['rustdesk']);
  });

  it('caps results to the specified limit and prioritizes exact/prefix name matches', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      ...SAMPLE_CATALOG[0],
      id: `app-${i}`,
      name: i === 7 ? 'Sync' : `MyTool ${i}`,
      i18n: { zh: '包含 sync 关键词', en: 'contains sync keyword' },
    }));
    const results = filterQuickAddApps(many, 'sync', 6);
    expect(results).toHaveLength(6);
    expect(results[0]?.id).toBe('app-7');
  });
});

describe('mergeCollectionApps', () => {
  it('skips frozen apps and preserves existing saved version tags without overwriting', () => {
    const frozenApp: StackCatalogApp = {
      ...SAMPLE_CATALOG[0],
      id: 'frozen-app',
      name: 'FrozenApp',
      frozen: true,
    };
    const liveFrozenApp: StackCatalogApp = {
      ...SAMPLE_CATALOG[1],
      id: 'live-frozen',
      name: 'LiveFrozen',
      frozen: false,
    };
    const catalogById = new Map<string, StackCatalogApp>([
      ['localsend', SAMPLE_CATALOG[0]],
      ['notesnook', SAMPLE_CATALOG[1]],
      ['frozen-app', frozenApp],
      ['live-frozen', liveFrozenApp],
    ]);
    const existingInstalled = {
      localsend: { tag: 'v1.15.0', savedAt: '2026-01-01T00:00:00Z' },
    };
    const latest = {
      localsend: { tag: 'v1.20.0', publishedAt: '2026-12-20T00:00:00Z', url: 'https://github.com/localsend/localsend/releases/tag/v1.20.0' },
      notesnook: { tag: 'v3.1.0', publishedAt: '2026-12-20T00:00:00Z', url: 'https://github.com/streetwriters/notesnook/releases/tag/v3.1.0' },
      'live-frozen': { tag: 'v9.9.9', publishedAt: '2026-12-20T00:00:00Z', url: 'https://github.com/x/y/releases/tag/v9.9.9', frozen: true },
    };

    const res = mergeCollectionApps(
      ['localsend', 'notesnook', 'frozen-app', 'live-frozen', 'missing-id'],
      existingInstalled,
      catalogById,
      latest,
      '2026-12-29T00:00:00Z',
    );

    expect(res.addedCount).toBe(1);
    expect(res.alreadySavedCount).toBe(1);
    expect(res.skippedFrozenCount).toBe(2);
    // Existing old version tag MUST NOT be overwritten
    expect(res.nextInstalled.localsend).toEqual({ tag: 'v1.15.0', savedAt: '2026-01-01T00:00:00Z' });
    // Newly imported app uses latest tag
    expect(res.nextInstalled.notesnook).toEqual({ tag: 'v3.1.0', savedAt: '2026-12-29T00:00:00Z' });
    // Frozen apps MUST NOT be imported
    expect(res.nextInstalled['frozen-app']).toBeUndefined();
    expect(res.nextInstalled['live-frozen']).toBeUndefined();
  });
});

describe('buildPlatformDownloadRows', () => {
  it('lists supported platforms and avoids duplicating x64 fallback for windows-arm64', () => {
    const rows = buildPlatformDownloadRows(SAMPLE_ENTITY, 'zh');
    expect(rows.map((r) => r.target)).toEqual(['macos-arm64', 'macos-x64', 'windows-x64', 'android-arm64']);
    const winRow = rows.find((r) => r.target === 'windows-x64');
    expect(winRow?.matchTargets).toEqual(['windows-x64', 'windows-arm64']);
    expect(winRow?.formatLabel).toBe('.exe');
    expect(formatPackageFormat('appimage')).toBe('.AppImage');
  });
});

describe('peek-client', () => {
  afterEach(() => {
    clearAppDetailCache();
    vi.restoreAllMocks();
  });

  it('caches static JSON fetches per app id and recovers after failure', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, json: async () => SAMPLE_ENTITY });
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchAppDetail('/RelDock/', 'localsend')).rejects.toThrow('HTTP 500');
    const first = await fetchAppDetail('/RelDock/', 'localsend');
    const second = await fetchAppDetail('/RelDock/', 'localsend');
    expect(first.id).toBe('localsend');
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith('/RelDock/api/v1/apps/localsend.json');
  });

  it('resolves peek view model with subpath icon, OS commands, notes, and SHA-256', () => {
    const macModel = resolvePeekModel(SAMPLE_ENTITY, 'macos-arm64', 'zh', '/RelDock/');
    expect(macModel.iconUrl).toBe('/RelDock/icons/localsend.webp');
    expect(macModel.installNote).toBe('系统设置放行');
    expect(macModel.osCommands.map((c) => c.id)).toEqual(['brew']);
    expect(macModel.sha256).toBe('a'.repeat(64));
    expect(macModel.virusTotalUrl).toContain('virustotal.com/gui/file/');

    const linuxModel = resolvePeekModel(SAMPLE_ENTITY, 'linux-x64', 'en', '/RelDock/');
    expect(linuxModel.resolved).toBeNull();
    expect(linuxModel.osCommands.map((c) => c.id)).toEqual(['flatpak']);
  });
});
