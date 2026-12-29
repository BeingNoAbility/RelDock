import { describe, expect, it } from 'vitest';
import type { AppRegistryEntry, RawReleaseAsset } from '@reldock/schema';
import {
  computeTrustSignals,
  normalizeGitHubDownloadUrl,
  parseHomebrewCasks,
  parseScoopManifest,
  verifyCrossRegistry,
  type CrossRegistryIndex,
} from '../src/index.js';

const NOW = '2026-04-01T12:00:00Z';
const SHA_MATCH = '1'.repeat(64);
const SHA_ALT = '2'.repeat(64);
const SHA_CONFLICT = '9'.repeat(64);
const MAC_ARM_URL =
  'https://github.com/localsend/localsend/releases/download/v1.17.0/LocalSend-1.17.0-macos-arm64.dmg';
const MAC_X64_URL =
  'https://github.com/localsend/localsend/releases/download/v1.17.0/LocalSend-1.17.0-macos-x64.dmg';
const WIN_ZIP_URL =
  'https://github.com/localsend/localsend/releases/download/v1.17.0/LocalSend-1.17.0-windows-x86-64.zip';

const ENTRY: AppRegistryEntry = {
  id: 'localsend',
  repo: 'localsend/localsend',
  name: 'LocalSend',
  categories: ['file-transfer'],
  i18n: { en: 'LAN file sharing.', zh: '局域网互传。' },
  ecosystems: {
    homebrewCask: 'localsend',
    scoop: 'extras/localsend',
  },
};

function makeAssets(digestOverrides?: { mac?: string | null; win?: string | null }): RawReleaseAsset[] {
  return [
    {
      name: 'LocalSend-1.17.0-macos-arm64.dmg',
      browserDownloadUrl: MAC_ARM_URL,
      size: 25_000_000,
      digest: digestOverrides && 'mac' in digestOverrides ? digestOverrides.mac : `sha256:${SHA_MATCH}`,
    },
    {
      name: 'LocalSend-1.17.0-macos-x64.dmg',
      browserDownloadUrl: MAC_X64_URL,
      size: 26_000_000,
      digest: `sha256:${SHA_ALT}`,
    },
    {
      name: 'LocalSend-1.17.0-windows-x86-64.zip',
      browserDownloadUrl: WIN_ZIP_URL,
      size: 22_000_000,
      digest: digestOverrides && 'win' in digestOverrides ? digestOverrides.win : `sha256:${SHA_MATCH}`,
    },
  ];
}

describe('cross-registry SHA-256 verification (anti-false-positive iron law)', () => {
  it('verifies matching Homebrew Cask variations and Scoop architecture blocks -> Tier A', () => {
    const brewIndex = parseHomebrewCasks([
      {
        token: 'localsend',
        version: '1.17.0',
        url: MAC_X64_URL,
        sha256: SHA_ALT,
        variations: {
          arm64_sequoia: { url: MAC_ARM_URL, sha256: SHA_MATCH },
        },
      },
    ]);
    const scoopRec = parseScoopManifest('extras/localsend', {
      version: '1.17.0',
      architecture: {
        '64bit': {
          url: `${WIN_ZIP_URL}#/dl.zip`,
          hash: `sha256:${SHA_MATCH}`,
        },
      },
    });
    const index: CrossRegistryIndex = {
      homebrewCasks: brewIndex,
      scoopManifests: new Map(scoopRec ? [['extras/localsend', scoopRec]] : []),
    };

    expect(normalizeGitHubDownloadUrl(`${WIN_ZIP_URL}#/dl.zip`)).toBe(WIN_ZIP_URL);
    const checks = verifyCrossRegistry(ENTRY, 'v1.17.0', makeAssets(), index, NOW);
    expect(checks).toHaveLength(2);
    expect(checks.every((c) => c.status === 'verified')).toBe(true);

    const trust = computeTrustSignals({
      repoPinned: true,
      hasDigest: true,
      immutableRelease: false,
      hasAttestation: false,
      flathubVerified: false,
      fdroidListed: false,
      crossRegistry: checks,
      frozen: false,
      freezeReasons: [],
    });
    expect(trust.tier).toBe('A');
    expect(trust.label).toBe('cross-registry-verified');
  });

  it('stays neutral (unavailable) for pre-2025-06-03 legacy GitHub assets with digest=null', () => {
    const brewIndex = parseHomebrewCasks([
      { token: 'localsend', version: '1.17.0', url: MAC_ARM_URL, sha256: SHA_MATCH },
    ]);
    const index: CrossRegistryIndex = { homebrewCasks: brewIndex, scoopManifests: new Map() };
    const checks = verifyCrossRegistry(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      'v1.17.0',
      makeAssets({ mac: null }),
      index,
      NOW,
    );
    expect(checks[0]?.status).toBe('unavailable');
  });

  it('stays neutral (unavailable) when Homebrew Cask specifies :no_check or no_check', () => {
    const brewIndex = parseHomebrewCasks([
      { token: 'localsend', version: '1.17.0', url: MAC_ARM_URL, sha256: 'no_check' },
    ]);
    const index: CrossRegistryIndex = { homebrewCasks: brewIndex, scoopManifests: new Map() };
    const checks = verifyCrossRegistry(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      'v1.17.0',
      makeAssets(),
      index,
      NOW,
    );
    expect(checks[0]?.status).toBe('unavailable');
  });

  it('stays neutral (pending) when upstream Homebrew/Scoop version lags behind GitHub release', () => {
    const brewIndex = parseHomebrewCasks([
      { token: 'localsend', version: '1.16.1', url: MAC_ARM_URL, sha256: SHA_CONFLICT },
    ]);
    const index: CrossRegistryIndex = { homebrewCasks: brewIndex, scoopManifests: new Map() };
    const checks = verifyCrossRegistry(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      'v1.17.0',
      makeAssets(),
      index,
      NOW,
    );
    expect(checks[0]?.status).toBe('pending');
  });

  it('stays neutral (unavailable) when download URL points to a different host or file', () => {
    const brewIndex = parseHomebrewCasks([
      {
        token: 'localsend',
        version: '1.17.0',
        url: 'https://cdn.localsend.org/LocalSend-1.17.0.dmg',
        sha256: SHA_CONFLICT,
      },
    ]);
    const index: CrossRegistryIndex = { homebrewCasks: brewIndex, scoopManifests: new Map() };
    const checks = verifyCrossRegistry(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      'v1.17.0',
      makeAssets(),
      index,
      NOW,
    );
    expect(checks[0]?.status).toBe('unavailable');
  });

  it('triggers mismatch ONLY on same version + exact GitHub URL + both non-empty hashes differing', () => {
    const brewIndex = parseHomebrewCasks([
      {
        token: 'localsend',
        version: '1.17.0',
        url: MAC_X64_URL,
        sha256: SHA_ALT,
        variations: {
          arm64_sequoia: { url: MAC_ARM_URL, sha256: SHA_CONFLICT },
        },
      },
    ]);
    const index: CrossRegistryIndex = { homebrewCasks: brewIndex, scoopManifests: new Map() };
    const checks = verifyCrossRegistry(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      'v1.17.0',
      makeAssets(),
      index,
      NOW,
    );
    expect(checks[0]?.status).toBe('mismatch');
    expect(checks[0]?.upstreamSha256).toBe(SHA_CONFLICT);
  });
});
