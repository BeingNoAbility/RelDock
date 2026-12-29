import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildFreshEntity, buildFrozenEntity } from '../src/entity-builder.js';
import { loadRegistry } from '../src/registry-loader.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createBaseRegistry(collectionsYaml?: string): string {
  const rootDir = mkdtempSync(join(tmpdir(), 'reldock-reg-'));
  tempDirs.push(rootDir);
  const regDir = join(rootDir, 'registry');
  mkdirSync(regDir, { recursive: true });

  writeFileSync(
    join(regDir, 'categories.yaml'),
    `- id: utilities\n  en: Utilities\n  zh: 实用工具\n`,
    'utf8',
  );
  writeFileSync(
    join(regDir, 'denylist.yaml'),
    `blockedKeywords: [v2ray]\nblockedTopics: [circumvention]\nblockedRepos: []\n`,
    'utf8',
  );
  writeFileSync(
    join(regDir, 'apps.yaml'),
    [
      '- id: localsend',
      '  repo: localsend/localsend',
      '  name: LocalSend',
      '  categories: [utilities]',
      '  alternativesTo: [AirDrop, 隔空投送]',
      '  i18n:',
      '    en: LAN file transfer.',
      '    zh: 局域网文件互传。',
      '- id: rustdesk',
      '  repo: rustdesk/rustdesk',
      '  name: RustDesk',
      '  categories: [utilities]',
      '  alternativesTo: [TeamViewer, 向日葵]',
      '  i18n:',
      '    en: Remote desktop.',
      '    zh: 开源远程桌面。',
    ].join('\n'),
    'utf8',
  );

  if (collectionsYaml !== undefined) {
    writeFileSync(join(regDir, 'collections.yaml'), collectionsYaml, 'utf8');
  }
  return rootDir;
}

describe('registry-loader optional collections & fork resilience', () => {
  it('returns empty collections without error when collections.yaml is missing', () => {
    const rootDir = createBaseRegistry();
    const loaded = loadRegistry(rootDir);
    expect(loaded.apps).toHaveLength(2);
    expect(loaded.apps[0]?.alternativesTo).toEqual(['AirDrop', '隔空投送']);
    expect(loaded.collections).toEqual([]);
    expect(loaded.warnings).toEqual([]);
  });

  it('silently filters missing app IDs and omits emptied collections without throwing (fork guardrail)', () => {
    const rootDir = createBaseRegistry(
      [
        '- id: partial-pack',
        '  name:',
        '    zh: 部分保留包',
        '    en: Partial Pack',
        '  description:',
        '    zh: 包含一个已删除的软件 ID。',
        '    en: Contains a deleted app ID.',
        '  apps: [localsend, deleted-app, localsend, rustdesk]',
        '- id: emptied-pack',
        '  name:',
        '    zh: 全部被删包',
        '    en: Emptied Pack',
        '  description:',
        '    zh: Fork 删掉了里面全部软件。',
        '    en: Fork deleted every app in this pack.',
        '  apps: [gone-one, gone-two]',
      ].join('\n'),
    );

    const loaded = loadRegistry(rootDir);
    expect(loaded.collections).toHaveLength(1);
    expect(loaded.collections[0]?.id).toBe('partial-pack');
    expect(loaded.collections[0]?.apps).toEqual(['localsend', 'rustdesk']);
    expect(loaded.warnings.some((w) => w.includes('deleted-app'))).toBe(true);
    expect(loaded.warnings.some((w) => w.includes('emptied-pack') && w.includes('omitted'))).toBe(
      true,
    );
  });

  it('propagates alternativesTo in both buildFreshEntity and buildFrozenEntity', () => {
    const now = '2026-04-01T12:00:00Z';
    const entry = {
      id: 'bruno',
      repo: 'usebruno/bruno',
      name: 'Bruno',
      categories: ['developer-tools'],
      alternativesTo: ['Postman', 'Insomnia', 'Apifox'],
      i18n: { en: 'Offline API client.', zh: '离线接口调试工具。' },
    };
    const trust = {
      tier: 'C' as const,
      label: 'direct-from-source' as const,
      repoPinned: true,
      hasDigest: false,
      immutableRelease: false,
      hasAttestation: false,
      flathubVerified: false,
      fdroidListed: false,
      crossRegistry: [],
      frozen: false,
      freezeReasons: [],
    };
    const fresh = buildFreshEntity({
      entry,
      repoMeta: {
        id: 101,
        ownerId: 202,
        ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/202?v=4',
        fullName: 'usebruno/bruno',
        description: 'API client',
        topics: [],
        homepage: 'https://www.usebruno.com',
        licenseSpdxId: 'MIT',
        archived: false,
      },
      release: {
        id: 303,
        tag: 'v2.0.0',
        name: 'v2.0.0',
        publishedAt: now,
        htmlUrl: 'https://github.com/usebruno/bruno/releases/tag/v2.0.0',
        prerelease: false,
        body: '',
        immutable: false,
        assets: [],
      },
      matched: [],
      groups: [],
      trust,
      icon: {
        iconPath: 'icons/bruno.webp',
        filePath: '/tmp/bruno.webp',
        source: 'fallback',
        origin: 'fallback-monogram',
        bytes: 100,
      },
      syncedAt: now,
    });
    expect(fresh.alternativesTo).toEqual(['Postman', 'Insomnia', 'Apifox']);

    const frozen = buildFrozenEntity(
      fresh,
      { ...entry, alternativesTo: ['Postman', 'Hoppscotch'] },
      { ...trust, frozen: true, freezeReasons: ['test'] },
      now,
    );
    expect(frozen.alternativesTo).toEqual(['Postman', 'Hoppscotch']);
  });
});
