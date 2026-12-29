import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import type { AppRegistryEntry, Denylist, RepoLockEntry } from '@reldock/schema';
import { DenylistBlockedError, syncSingleApp, type FetchLike } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const NOW = '2026-04-01T12:00:00Z';
const SHA = 'd'.repeat(64);

const DENYLIST: Denylist = {
  blockedKeywords: ['v2ray'],
  blockedTopics: ['circumvention'],
  blockedRepos: [],
};

const ENTRY: AppRegistryEntry = {
  id: 'keepassxc',
  repo: 'keepassxreboot/keepassxc',
  name: 'KeePassXC',
  categories: ['security-privacy'],
  i18n: { en: 'Offline password manager.', zh: '离线密码管理器。' },
  licenseOverride: 'GPL-3.0-or-later',
  ecosystems: { flathub: 'org.keepassxc.KeePassXC' },
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('syncSingleApp end-to-end orchestration', () => {
  it('paginates 180+ release assets, applies licenseOverride, and computes Tier B provenance', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-sync-'));
    tempDirs.push(dir);

    const page1 = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      name: i === 0 ? 'KeePassXC-2.7.10-Win64.msi' : `extra-${i}.sha256`,
      browser_download_url: `https://github.com/keepassxreboot/keepassxc/releases/download/2.7.10/${i === 0 ? 'KeePassXC-2.7.10-Win64.msi' : `extra-${i}.sha256`}`,
      size: 28_000_000,
      digest: `sha256:${SHA}`,
    }));
    const page2 = Array.from({ length: 85 }, (_, i) => ({
      id: 101 + i,
      name: i === 84 ? 'KeePassXC-2.7.10-arm64.dmg' : `sig-${i}.asc`,
      browser_download_url: `https://github.com/keepassxreboot/keepassxc/releases/download/2.7.10/${i === 84 ? 'KeePassXC-2.7.10-arm64.dmg' : `sig-${i}.asc`}`,
      size: 32_000_000,
      digest: `sha256:${SHA}`,
    }));

    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/keepassxreboot/keepassxc')) {
        return makeJsonResponse({
          id: 555,
          full_name: 'keepassxreboot/keepassxc',
          description: 'Offline password manager',
          topics: ['passwords'],
          homepage: 'https://keepassxc.org',
          owner: { id: 777, avatar_url: 'https://avatars.githubusercontent.com/u/777?v=4' },
          license: { spdx_id: 'NOASSERTION' },
        });
      }
      if (url.endsWith('/releases/latest')) {
        return makeJsonResponse({
          id: 9999,
          tag_name: '2.7.10',
          name: 'KeePassXC 2.7.10',
          published_at: NOW,
          html_url: 'https://github.com/keepassxreboot/keepassxc/releases/tag/2.7.10',
          immutable: true,
          body: 'Release notes.',
          assets: page1,
        });
      }
      if (url.includes('/releases/9999/assets?per_page=100&page=1')) return makeJsonResponse(page1);
      if (url.includes('/releases/9999/assets?per_page=100&page=2')) return makeJsonResponse(page2);
      if (url.includes('/attestations/')) return makeJsonResponse({ attestations: [] }, 404);
      if (url.includes('flathub.org')) return makeJsonResponse({ verified: true });
      return new Response(null, { status: 404 });
    };

    const result = await syncSingleApp(ENTRY, {
      rootDir: dir,
      denylist: DENYLIST,
      crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
      githubOpts: { fetchImpl: mockFetch, token: 'test-only-not-secret' },
      fetchImpl: mockFetch,
      skipIcons: true,
      syncedAt: NOW,
    });

    expect(result.rawAssetCount).toBe(185);
    expect(result.entity.license).toEqual({ spdxId: 'GPL-3.0-or-later', osiApproved: true });
    expect(result.entity.platforms).toEqual(['macos', 'windows']);
    expect(result.entity.trust.tier).toBe('B');
    expect(result.entity.trust.immutableRelease).toBe(true);
    expect(result.entity.trust.flathubVerified).toBe(true);

    // Simulate owner_id hijack on next sync -> preserves previous safe entity!
    const prevLock: RepoLockEntry = result.lockEntry;
    const hijackedFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/keepassxreboot/keepassxc')) {
        return makeJsonResponse({
          id: 555,
          full_name: 'keepassxreboot/keepassxc',
          description: 'Offline password manager',
          topics: [],
          owner: { id: 666666, avatar_url: 'https://avatars.githubusercontent.com/u/666666?v=4' },
          license: { spdx_id: 'NOASSERTION' },
        });
      }
      if (url.endsWith('/releases/latest')) {
        return makeJsonResponse({
          id: 10000,
          tag_name: '2.7.11',
          published_at: NOW,
          html_url: 'https://github.com/keepassxreboot/keepassxc/releases/tag/2.7.11',
          assets: [page1[0]],
        });
      }
      return new Response(null, { status: 404 });
    };

    const frozenResult = await syncSingleApp(ENTRY, {
      rootDir: dir,
      denylist: DENYLIST,
      crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
      previousLock: prevLock,
      previousEntity: result.entity,
      githubOpts: { fetchImpl: hijackedFetch },
      fetchImpl: hijackedFetch,
      skipIcons: true,
      skipAttestations: true,
      skipFlathubVerify: true,
      syncedAt: NOW,
    });

    expect(frozenResult.entity.trust.frozen).toBe(true);
    expect(frozenResult.entity.release.tag).toBe('2.7.10');
    expect(frozenResult.entity.ownerId).toBe(777);
    expect(frozenResult.lockEntry.owner_id).toBe(777);
  });

  it('blocks sync when live GitHub repo metadata hits denylist', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-deny-'));
    tempDirs.push(dir);
    const badFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/releases/latest')) {
        return makeJsonResponse({
          id: 1,
          tag_name: 'v1.0.0',
          published_at: NOW,
          html_url: 'https://github.com/foo/bar/releases/tag/v1.0.0',
          assets: [],
        });
      }
      return makeJsonResponse({
        id: 1,
        full_name: 'foo/bar',
        description: 'v2ray client',
        topics: ['circumvention'],
        owner: { id: 2, avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4' },
      });
    };

    await expect(
      syncSingleApp(
        { ...ENTRY, id: 'foo', repo: 'foo/bar' },
        {
          rootDir: dir,
          denylist: DENYLIST,
          crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
          githubOpts: { fetchImpl: badFetch },
          fetchImpl: badFetch,
          skipIcons: true,
          syncedAt: NOW,
        },
      ),
    ).rejects.toThrow(DenylistBlockedError);
  });

  it('refuses User personal avatars and uses Flathub icons during live syncSingleApp', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-sync-icons-'));
    tempDirs.push(dir);
    const pngBuf = await sharp({
      create: { width: 96, height: 96, channels: 4, background: { r: 34, g: 139, b: 230, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const userAvatarCalls: string[] = [];
    const userFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('avatars.githubusercontent.com')) userAvatarCalls.push(url);
      if (url.endsWith('/repos/exelban/stats')) {
        return makeJsonResponse({
          id: 888,
          full_name: 'exelban/stats',
          description: 'macOS system monitor',
          topics: [],
          owner: {
            id: 999,
            type: 'User',
            avatar_url: 'https://avatars.githubusercontent.com/u/999?v=4',
          },
          license: { spdx_id: 'MIT' },
        });
      }
      if (url.endsWith('/releases/latest')) {
        return makeJsonResponse({
          id: 111,
          tag_name: 'v2.11.0',
          published_at: NOW,
          html_url: 'https://github.com/exelban/stats/releases/tag/v2.11.0',
          assets: [
            {
              id: 1,
              name: 'Stats.dmg',
              browser_download_url: 'https://github.com/exelban/stats/releases/download/v2.11.0/Stats.dmg',
              size: 12_000_000,
              digest: `sha256:${SHA}`,
            },
          ],
        });
      }
      return new Response(null, { status: 404 });
    };

    const userResult = await syncSingleApp(
      {
        id: 'stats',
        repo: 'exelban/stats',
        name: 'Stats',
        categories: ['utilities'],
        i18n: { en: 'Menu bar monitor.', zh: '菜单栏监控。' },
      },
      {
        rootDir: dir,
        denylist: DENYLIST,
        crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
        githubOpts: { fetchImpl: userFetch },
        fetchImpl: userFetch,
        skipAttestations: true,
        syncedAt: NOW,
      },
    );
    expect(userResult.icon.source).toBe('fallback');
    expect(userResult.icon.origin).toBe('fallback-monogram');
    expect(userAvatarCalls).toEqual([]);

    const flathubFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/keepassxreboot/keepassxc')) {
        return makeJsonResponse({
          id: 555,
          full_name: 'keepassxreboot/keepassxc',
          description: 'Offline password manager',
          topics: [],
          owner: {
            id: 777,
            type: 'Organization',
            avatar_url: 'https://avatars.githubusercontent.com/u/777?v=4',
          },
          license: { spdx_id: 'GPL-3.0-or-later' },
        });
      }
      if (url.endsWith('/releases/latest')) {
        return makeJsonResponse({
          id: 222,
          tag_name: '2.7.10',
          published_at: NOW,
          html_url: 'https://github.com/keepassxreboot/keepassxc/releases/tag/2.7.10',
          assets: [
            {
              id: 1,
              name: 'KeePassXC-2.7.10-Win64.msi',
              browser_download_url:
                'https://github.com/keepassxreboot/keepassxc/releases/download/2.7.10/KeePassXC-2.7.10-Win64.msi',
              size: 28_000_000,
              digest: `sha256:${SHA}`,
            },
          ],
        });
      }
      if (url.includes('/api/v2/verification/')) return makeJsonResponse({ verified: true });
      if (url.includes('/api/v2/appstream/')) {
        return makeJsonResponse({ icon: 'https://dl.flathub.org/media/keepassxc/icon.png' });
      }
      if (url === 'https://dl.flathub.org/media/keepassxc/icon.png') {
        return new Response(new Uint8Array(pngBuf), { status: 200 });
      }
      return new Response(null, { status: 404 });
    };

    const orgFlathubResult = await syncSingleApp(ENTRY, {
      rootDir: dir,
      denylist: DENYLIST,
      crossRegistryIndex: { homebrewCasks: new Map(), scoopManifests: new Map() },
      githubOpts: { fetchImpl: flathubFetch },
      fetchImpl: flathubFetch,
      skipAttestations: true,
      syncedAt: NOW,
    });
    expect(orgFlathubResult.icon.source).toBe('fetched');
    expect(orgFlathubResult.icon.origin).toBe('flathub');
  });
});
