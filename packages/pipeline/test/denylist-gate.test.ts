import { describe, expect, it } from 'vitest';
import type { AppRegistryEntry, Denylist } from '@reldock/schema';
import {
  DenylistBlockedError,
  assertRegistryDenylistClean,
  checkGitHubRepoDenylist,
  checkRegistryEntryDenylist,
  matchesKeywordSafe,
  type GitHubRepoMetadata,
} from '../src/index.js';

const DENYLIST: Denylist = {
  blockedKeywords: ['v2ray', 'clash verge', 'keygen', 'crack', '科学上网', '破解版'],
  blockedTopics: ['proxy-client', 'circumvention', 'crack', 'rat'],
  blockedRepos: ['2dust/v2rayn', 'evil-org/*'],
};

function makeEntry(overrides: Partial<AppRegistryEntry> = {}): AppRegistryEntry {
  return {
    id: 'localsend',
    repo: 'localsend/localsend',
    name: 'LocalSend',
    categories: ['file-transfer'],
    i18n: {
      en: 'Send files over local Wi-Fi.',
      zh: '局域网文件互传工具。',
    },
    ...overrides,
  };
}

function makeRepoMeta(overrides: Partial<GitHubRepoMetadata> = {}): GitHubRepoMetadata {
  return {
    id: 526417811,
    ownerId: 112640262,
    ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/112640262?v=4',
    fullName: 'localsend/localsend',
    description: 'An open-source cross-platform alternative to AirDrop.',
    topics: ['airdrop', 'file-sharing', 'flutter'],
    homepage: 'https://localsend.org',
    licenseSpdxId: 'MIT',
    archived: false,
    ...overrides,
  };
}

describe('denylist-gate (compliance & ReDoS safety)', () => {
  it('blocks disallowed registry entries by keyword, repo, and wildcard org', () => {
    const proxyEntry = makeEntry({
      id: 'bad-proxy',
      repo: '2dust/v2rayN',
      name: 'v2rayN',
      i18n: { en: 'A v2ray proxy GUI.', zh: '科学上网客户端。' },
    });
    const hit = checkRegistryEntryDenylist(proxyEntry, DENYLIST);
    expect(hit).not.toBeNull();
    expect(hit?.stage).toBe('registry');
    expect(hit?.reasons).toEqual(
      expect.arrayContaining(['blockedRepo:2dust/v2rayn', 'blockedKeyword:v2ray', 'blockedKeyword:科学上网']),
    );

    const orgEntry = makeEntry({ id: 'org-bad', repo: 'evil-org/stealth-app' });
    expect(checkRegistryEntryDenylist(orgEntry, DENYLIST)?.reasons).toContain('blockedRepo:evil-org/*');

    expect(() => assertRegistryDenylistClean([makeEntry(), proxyEntry], DENYLIST)).toThrow(
      DenylistBlockedError,
    );
  });

  it('blocks disguised entries via live GitHub description and topics', () => {
    const disguised = makeEntry({ id: 'innocent-name', repo: 'someone/innocent-app' });
    expect(checkRegistryEntryDenylist(disguised, DENYLIST)).toBeNull();

    const ghMeta = makeRepoMeta({
      fullName: 'someone/innocent-app',
      description: 'Fast Clash Verge GUI client with subscription support',
      topics: ['networking', 'circumvention'],
    });
    const ghHit = checkGitHubRepoDenylist(disguised, ghMeta, DENYLIST);
    expect(ghHit).not.toBeNull();
    expect(ghHit?.stage).toBe('github');
    expect(ghHit?.reasons).toEqual(
      expect.arrayContaining(['blockedKeyword:clash verge', 'blockedTopic:circumvention']),
    );
  });

  it('does not false-positive on lawful tools or ASCII word substrings', () => {
    expect(checkRegistryEntryDenylist(makeEntry(), DENYLIST)).toBeNull();
    expect(checkGitHubRepoDenylist(makeEntry(), makeRepoMeta(), DENYLIST)).toBeNull();
    expect(matchesKeywordSafe('Firecracker microVM operating cleanly', 'crack')).toBe(false);
    expect(matchesKeywordSafe('operating system utility', 'rat')).toBe(false);
    expect(matchesKeywordSafe('Download software crack here', 'crack')).toBe(true);
    expect(matchesKeywordSafe('绿色破解版下载', '破解版')).toBe(true);
  });

  it('stays linear-time (ReDoS-safe) on large pathological strings', () => {
    const huge = `${'a-'.repeat(30_000)}normal-app`;
    const started = performance.now();
    expect(matchesKeywordSafe(huge, 'v2ray')).toBe(false);
    expect(matchesKeywordSafe(huge, 'keygen')).toBe(false);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('never scans alternativesTo in checkRegistryEntryDenylist to prevent false positives', () => {
    const entryWithAlternatives = makeEntry({
      alternativesTo: ['AirDrop', 'v2ray', 'crack'],
    });
    expect(checkRegistryEntryDenylist(entryWithAlternatives, DENYLIST)).toBeNull();
  });
});
