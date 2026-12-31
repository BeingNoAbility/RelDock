import { describe, expect, it } from 'vitest';
import { formatSimilarMatch } from '../src/i18n/search';
import { boundedEditDistance, matchApp, type SearchableApp } from '../src/lib/fuzzy-search';
import {
  filterQuickAddApps,
  matchQuickAddApps,
  type StackCatalogApp,
} from '../src/lib/stack-catalog';

const LOCALSEND: SearchableApp = {
  id: 'localsend',
  name: 'LocalSend',
  repo: 'localsend/localsend',
  desc: '同一局域网下手机与电脑互传文件和文字，全平台 AirDrop 平替。 Send files over local Wi-Fi.',
  alternativesTo: ['AirDrop', '隔空投送', 'SHAREit'],
};

const BRUNO: SearchableApp = {
  id: 'bruno',
  name: 'Bruno',
  repo: 'usebruno/bruno',
  desc: '轻量高速的本地接口调试工具。 Fast, offline API testing tool.',
  alternativesTo: ['Postman', 'Insomnia', 'Apifox'],
};

const VSCODIUM: SearchableApp = {
  id: 'vscodium',
  name: 'VSCodium',
  repo: 'VSCodium/vscodium',
  desc: '纯净无追踪的开源版 VS Code 代码编辑器。 Clean edition of VS Code.',
  alternativesTo: ['VS Code'],
};

const QBITTORRENT: SearchableApp = {
  id: 'qbittorrent-enhanced',
  name: 'qBittorrent Enhanced',
  repo: 'c0re100/qBittorrent-Enhanced-Edition',
  desc: '基于 qBittorrent 的开源下载工具增强版。 Open-source BitTorrent client.',
  alternativesTo: ['uTorrent', 'BitComet', '迅雷'],
};

const OBS: SearchableApp = {
  id: 'obs-studio',
  name: 'OBS Studio',
  repo: 'obsproject/obs-studio',
  desc: '免费开源的专业录屏与直播软件。 Free app for screen recording and live streaming.',
  alternativesTo: ['Bandicam', 'Loom', 'Streamlabs'],
};

const PDFSAM: SearchableApp = {
  id: 'pdfsam',
  name: 'PDFsam Basic',
  repo: 'torakiki/pdfsam',
  desc: '开源 PDF 拆分与合并工具。 Split and merge PDF files.',
  alternativesTo: ['Adobe Acrobat', 'Smallpdf'],
};

const RUSTDESK: SearchableApp = {
  id: 'rustdesk',
  name: 'RustDesk',
  repo: 'rustdesk/rustdesk',
  desc: '跨平台开源远程桌面工具。 Open-source remote desktop software.',
  alternativesTo: ['TeamViewer', 'AnyDesk', '向日葵', 'ToDesk'],
};

const POT_TRANSLATOR: SearchableApp = {
  id: 'pot-desktop',
  name: 'Pot',
  repo: 'pot-app/pot-desktop',
  desc: '跨平台划词翻译与 OCR 识别软件，支持剪贴板监听。 Cross-platform translation and clipboard OCR tool.',
  alternativesTo: ['Bob', 'DeepL'],
};

const STACK_CATALOG: StackCatalogApp[] = [
  LOCALSEND,
  BRUNO,
  VSCODIUM,
  QBITTORRENT,
  OBS,
  RUSTDESK,
].map((app) => ({
  id: app.id,
  name: app.name,
  repo: app.repo ?? '',
  i18n: { zh: app.desc, en: app.desc },
  alternativesTo: [...app.alternativesTo],
  latestTag: 'v1.0.0',
  publishedAt: '2026-12-01T00:00:00Z',
  releaseUrl: `https://github.com/${app.repo ?? ''}/releases/tag/v1.0.0`,
  frozen: false,
  iconUrl: `/icons/${app.id}.webp`,
  detailUrl: `/zh/app/${app.id}/`,
  platforms: ['windows', 'macos'],
  ecosystems: {},
  release: { tag: 'v1.0.0', htmlUrl: `https://github.com/${app.repo ?? ''}/releases/tag/v1.0.0` },
  assets: [],
}));

describe('boundedEditDistance', () => {
  it('computes exact, 1-edit, 2-edit, and adjacent transposition distances with early bound', () => {
    expect(boundedEditDistance('bruno', 'bruno', 1)).toBe(0);
    expect(boundedEditDistance('loclsend', 'localsend', 2)).toBe(1);
    expect(boundedEditDistance('potman', 'postman', 2)).toBe(1);
    expect(boundedEditDistance('brnuo', 'bruno', 1)).toBe(1);
    expect(boundedEditDistance('loclsnd', 'localsend', 2)).toBe(2);
    expect(boundedEditDistance('pstm', 'postman', 1)).toBeGreaterThan(1);
    expect(boundedEditDistance('abcdef', 'zzzzzz', 2)).toBeGreaterThan(2);
  });
});

describe('matchApp fuzzy matching and alternativesTo hints', () => {
  it('matches common typo queries across name, id, compact forms, and alternatives', () => {
    const localsendRes = matchApp(LOCALSEND, 'loclsend');
    expect(localsendRes.matched).toBe(true);
    expect(localsendRes.matchedAlternative).toBeNull();

    const potmanRes = matchApp(BRUNO, 'potman');
    expect(potmanRes.matched).toBe(true);
    expect(potmanRes.matchedAlternative).toBe('Postman');

    const vsCodiumRes = matchApp(VSCODIUM, 'vs codium');
    expect(vsCodiumRes.matched).toBe(true);
    expect(vsCodiumRes.matchedAlternative).toBeNull();

    const vscodumRes = matchApp(VSCODIUM, 'vscodum');
    expect(vscodumRes.matched).toBe(true);
    expect(vscodumRes.matchedAlternative).toBeNull();

    const qbitRes = matchApp(QBITTORRENT, 'qbitorrent');
    expect(qbitRes.matched).toBe(true);
    expect(qbitRes.matchedAlternative).toBeNull();

    const brnuoRes = matchApp(BRUNO, 'brnuo');
    expect(brnuoRes.matched).toBe(true);
    expect(brnuoRes.matchedAlternative).toBeNull();
  });

  it('returns matchedAlternative only when matched via alternativesTo and not directly via name/id/repo', () => {
    expect(matchApp(BRUNO, 'Postman')).toMatchObject({
      matched: true,
      matchedAlternative: 'Postman',
    });
    expect(matchApp(BRUNO, 'Bruno')).toMatchObject({
      matched: true,
      matchedAlternative: null,
    });
    expect(matchApp(BRUNO, 'usebruno/bruno')).toMatchObject({
      matched: true,
      matchedAlternative: null,
    });
    expect(matchApp(BRUNO, 'bruno postman')).toMatchObject({
      matched: true,
      matchedAlternative: null,
    });
    expect(matchApp(VSCODIUM, 'vs code')).toMatchObject({
      matched: true,
      matchedAlternative: 'VS Code',
    });
    expect(matchApp(LOCALSEND, 'airdrop')).toMatchObject({
      matched: true,
      matchedAlternative: 'AirDrop',
    });
  });

  it('supports Chinese substring and Chinese alternative search', () => {
    expect(matchApp(OBS, '录屏')).toMatchObject({ matched: true, matchedAlternative: null });
    expect(matchApp(POT_TRANSLATOR, '翻译')).toMatchObject({
      matched: true,
      matchedAlternative: null,
    });
    expect(matchApp(POT_TRANSLATOR, '剪贴')).toMatchObject({
      matched: true,
      matchedAlternative: null,
    });
    expect(matchApp(RUSTDESK, '向日葵')).toMatchObject({
      matched: true,
      matchedAlternative: '向日葵',
    });
    expect(matchApp(LOCALSEND, '隔空投送')).toMatchObject({
      matched: true,
      matchedAlternative: '隔空投送',
    });
  });

  it('enforces short-token (<4 chars) exact/prefix/substring-only guard against false positives', () => {
    const neoBackup: SearchableApp = {
      id: 'neo-backup',
      name: 'Neo Backup',
      repo: 'NeoApplications/Neo-Backup',
      desc: 'Android backup manager.',
      alternativesTo: ['Titanium Backup'],
    };
    expect(matchApp(OBS, 'obs').matched).toBe(true);
    expect(matchApp(PDFSAM, 'pdf').matched).toBe(true);
    expect(matchApp(OBS, 'oba').matched).toBe(false);
    expect(matchApp(neoBackup, 'oba').matched).toBe(false);
    expect(matchApp(PDFSAM, 'pda').matched).toBe(false);
    expect(matchApp(BRUNO, 'pot').matched).toBe(false);
    expect(matchApp(BRUNO, 'pstm').matched).toBe(false);
  });

  it('applies multi-word AND semantics across fields', () => {
    expect(matchApp(OBS, 'obs 录屏').matched).toBe(true);
    expect(matchApp(OBS, 'obs nonexistent').matched).toBe(false);
    expect(matchApp(BRUNO, 'postman offline').matched).toBe(true);
    expect(matchApp(BRUNO, 'postman video').matched).toBe(false);
  });

  it('enforces weighted relevance ranking precedence across fields and match kinds', () => {
    const exactName: SearchableApp = {
      id: 'sync-exact',
      name: 'Syncbox',
      repo: 'org/tool-a',
      desc: 'utility',
      alternativesTo: [],
    };
    const prefixName: SearchableApp = {
      id: 'sync-prefix',
      name: 'Syncbox Pro',
      repo: 'org/tool-b',
      desc: 'utility',
      alternativesTo: [],
    };
    const subName: SearchableApp = {
      id: 'sync-sub',
      name: 'MySyncbox',
      repo: 'org/tool-c',
      desc: 'utility',
      alternativesTo: [],
    };
    const fuzzyName: SearchableApp = {
      id: 'sync-fuzzy',
      name: 'Syncbx',
      repo: 'org/tool-d',
      desc: 'utility',
      alternativesTo: [],
    };
    const altMatch: SearchableApp = {
      id: 'alt-match',
      name: 'Vault',
      repo: 'org/vault',
      desc: 'storage tool',
      alternativesTo: ['Syncbox'],
    };
    const repoMatch: SearchableApp = {
      id: 'repo-match',
      name: 'Alpha',
      repo: 'syncbox/alpha',
      desc: 'storage tool',
      alternativesTo: [],
    };
    const descMatch: SearchableApp = {
      id: 'desc-match',
      name: 'Beta',
      repo: 'org/beta',
      desc: 'compatible with Syncbox workflows',
      alternativesTo: [],
    };

    const ordered = [
      descMatch,
      repoMatch,
      altMatch,
      fuzzyName,
      subName,
      prefixName,
      exactName,
    ]
      .map((app) => ({ id: app.id, res: matchApp(app, 'syncbox') }))
      .filter((x) => x.res.matched)
      .sort((a, b) => b.res.score - a.res.score)
      .map((x) => x.id);

    expect(ordered).toEqual([
      'sync-exact',
      'sync-prefix',
      'sync-sub',
      'sync-fuzzy',
      'alt-match',
      'repo-match',
      'desc-match',
    ]);
  });
});

describe('formatSimilarMatch', () => {
  it('formats zh and en labels cleanly', () => {
    expect(formatSimilarMatch('zh', 'Postman')).toBe('匹配类似：Postman');
    expect(formatSimilarMatch('en', 'Postman')).toBe('Similar to: Postman');
  });
});

describe('stack-catalog fuzzy integration', () => {
  it('filters and ranks quick-add apps using fuzzy search while preserving compatibility', () => {
    expect(filterQuickAddApps(STACK_CATALOG, '   ')).toEqual([]);
    expect(filterQuickAddApps(STACK_CATALOG, 'loclsend').map((a) => a.id)).toEqual(['localsend']);
    expect(filterQuickAddApps(STACK_CATALOG, 'vs codium').map((a) => a.id)).toEqual(['vscodium']);
    expect(filterQuickAddApps(STACK_CATALOG, 'qbitorrent').map((a) => a.id)).toEqual([
      'qbittorrent-enhanced',
    ]);

    const potmanMatches = matchQuickAddApps(STACK_CATALOG, 'potman');
    expect(potmanMatches).toHaveLength(1);
    expect(potmanMatches[0]?.app.id).toBe('bruno');
    expect(potmanMatches[0]?.matchedAlternative).toBe('Postman');

    const brunoMatches = matchQuickAddApps(STACK_CATALOG, 'Bruno');
    expect(brunoMatches[0]?.app.id).toBe('bruno');
    expect(brunoMatches[0]?.matchedAlternative).toBeNull();
  });
});
