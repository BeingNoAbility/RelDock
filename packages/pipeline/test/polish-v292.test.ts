import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CrossRegistryCheckSchema,
  type AppRegistryEntry,
  type Denylist,
  type PlatformOs,
  type RawReleaseAsset,
  type ReleaseAssetMatch,
} from '@reldock/schema';
import {
  ICON_SIZE_PX,
  deriveVerifiedPlatforms,
  isAllowedIconBuffer,
  isAllowedRasterBuffer,
  isSafeUtf8SvgBuffer,
  looksLikeUnsafeSvg,
  normalizeBufferToWebp,
  parseHomebrewCasks,
  parseScoopManifest,
  syncSingleApp,
  verifyCrossRegistry,
  type CrossRegistryIndex,
  type FetchLike,
} from '../src/index.js';

const NOW = '2026-04-01T12:00:00Z';
const SHA_ARM = '1'.repeat(64);
const SHA_X64 = '2'.repeat(64);
const SHA_WIN = '3'.repeat(64);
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

const RAW_ASSETS: RawReleaseAsset[] = [
  {
    name: 'LocalSend-1.17.0-macos-x64.dmg',
    browserDownloadUrl: MAC_X64_URL,
    size: 26_000_000,
    digest: `sha256:${SHA_X64}`,
  },
  {
    name: 'LocalSend-1.17.0-macos-arm64.dmg',
    browserDownloadUrl: MAC_ARM_URL,
    size: 25_000_000,
    digest: `sha256:${SHA_ARM}`,
  },
  {
    name: 'LocalSend-1.17.0-windows-x86-64.zip',
    browserDownloadUrl: WIN_ZIP_URL,
    size: 22_000_000,
    digest: `sha256:${SHA_WIN}`,
  },
];

function makeMatchedAsset(name: string, url: string, os: PlatformOs, sha256: string): ReleaseAssetMatch {
  return {
    name,
    downloadUrl: url,
    size: 20_000_000,
    os,
    arch: 'x64',
    format: os === 'macos' ? 'dmg' : os === 'windows' ? 'zip' : os === 'android' ? 'apk' : 'appimage',
    installMode: 'installer',
    score: 0.9,
    recommended: true,
    matchedBy: 'heuristic',
    sha256,
    digest: `sha256:${sha256}`,
    reasons: [],
  };
}

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('v2.9.2 cross-registry asset-level verification metadata', () => {
  it('collects deduplicated sorted verifiedAssetNames & verifiedPlatforms for multi-asset and single-asset checks', () => {
    const brewIndex = parseHomebrewCasks([
      {
        token: 'localsend',
        version: '1.17.0',
        url: MAC_X64_URL,
        sha256: SHA_X64,
        variations: {
          arm64_sequoia: { url: MAC_ARM_URL, sha256: SHA_ARM },
          arm64_sonoma: { url: MAC_ARM_URL, sha256: SHA_ARM },
        },
      },
    ]);
    const scoopRec = parseScoopManifest('extras/localsend', {
      version: '1.17.0',
      architecture: {
        '64bit': { url: `${WIN_ZIP_URL}#/dl.zip`, hash: `sha256:${SHA_WIN}` },
      },
    });
    const index: CrossRegistryIndex = {
      homebrewCasks: brewIndex,
      scoopManifests: new Map(scoopRec ? [['extras/localsend', scoopRec]] : []),
    };
    const matched: ReleaseAssetMatch[] = [
      makeMatchedAsset('LocalSend-1.17.0-macos-x64.dmg', MAC_X64_URL, 'macos', SHA_X64),
      makeMatchedAsset('LocalSend-1.17.0-macos-arm64.dmg', MAC_ARM_URL, 'macos', SHA_ARM),
      makeMatchedAsset('LocalSend-1.17.0-windows-x86-64.zip', WIN_ZIP_URL, 'windows', SHA_WIN),
    ];

    const checks = verifyCrossRegistry(ENTRY, 'v1.17.0', RAW_ASSETS, index, NOW, matched);
    expect(checks).toHaveLength(2);

    const brewCheck = checks.find((c) => c.source === 'homebrew-cask');
    expect(brewCheck?.status).toBe('verified');
    expect(brewCheck?.verifiedAssetNames).toEqual([
      'LocalSend-1.17.0-macos-arm64.dmg',
      'LocalSend-1.17.0-macos-x64.dmg',
    ]);
    expect(brewCheck?.verifiedPlatforms).toEqual(['macos']);

    const scoopCheck = checks.find((c) => c.source === 'scoop');
    expect(scoopCheck?.status).toBe('verified');
    expect(scoopCheck?.verifiedAssetNames).toEqual(['LocalSend-1.17.0-windows-x86-64.zip']);
    expect(scoopCheck?.verifiedPlatforms).toEqual(['windows']);
  });

  it('omits verifiedAssetNames & verifiedPlatforms on mismatch, pending, and unavailable', () => {
    const mismatchIndex: CrossRegistryIndex = {
      homebrewCasks: parseHomebrewCasks([
        {
          token: 'localsend',
          version: '1.17.0',
          url: MAC_X64_URL,
          sha256: SHA_X64,
          variations: { arm64_sequoia: { url: MAC_ARM_URL, sha256: SHA_CONFLICT } },
        },
      ]),
      scoopManifests: new Map(),
    };
    const [mismatch] = verifyCrossRegistry(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      'v1.17.0',
      RAW_ASSETS,
      mismatchIndex,
      NOW,
    );
    expect(mismatch?.status).toBe('mismatch');
    expect(mismatch?.verifiedAssetNames).toBeUndefined();
    expect(mismatch?.verifiedPlatforms).toBeUndefined();

    const pendingIndex: CrossRegistryIndex = {
      homebrewCasks: parseHomebrewCasks([
        { token: 'localsend', version: '1.16.0', url: MAC_ARM_URL, sha256: SHA_ARM },
      ]),
      scoopManifests: new Map(),
    };
    const [pending] = verifyCrossRegistry(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      'v1.17.0',
      RAW_ASSETS,
      pendingIndex,
      NOW,
    );
    expect(pending?.status).toBe('pending');
    expect(pending?.verifiedAssetNames).toBeUndefined();
    expect(pending?.verifiedPlatforms).toBeUndefined();

    const unavailableIndex: CrossRegistryIndex = { homebrewCasks: new Map(), scoopManifests: new Map() };
    const [unavailable] = verifyCrossRegistry(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      'v1.17.0',
      RAW_ASSETS,
      unavailableIndex,
      NOW,
    );
    expect(unavailable?.status).toBe('unavailable');
    expect(unavailable?.verifiedAssetNames).toBeUndefined();
    expect(unavailable?.verifiedPlatforms).toBeUndefined();
  });

  it('derives verifiedPlatforms in canonical order and falls back cleanly by source when matchedAssets absent or missing', () => {
    const matched: ReleaseAssetMatch[] = [
      makeMatchedAsset('app.apk', 'https://github.com/o/r/releases/download/v1/app.apk', 'android', SHA_ARM),
      makeMatchedAsset('app.AppImage', 'https://github.com/o/r/releases/download/v1/app.AppImage', 'linux', SHA_ARM),
      makeMatchedAsset('app.zip', 'https://github.com/o/r/releases/download/v1/app.zip', 'windows', SHA_ARM),
      makeMatchedAsset('app.dmg', 'https://github.com/o/r/releases/download/v1/app.dmg', 'macos', SHA_ARM),
    ];
    expect(
      deriveVerifiedPlatforms(['app.apk', 'app.AppImage', 'app.zip', 'app.dmg'], 'homebrew-cask', matched),
    ).toEqual(['macos', 'windows', 'linux', 'android']);

    expect(deriveVerifiedPlatforms(['unmatched.dmg'], 'homebrew-cask')).toEqual(['macos']);
    expect(deriveVerifiedPlatforms(['unmatched.zip'], 'scoop')).toEqual(['windows']);
    expect(deriveVerifiedPlatforms(['unmatched.msi'], 'winget')).toEqual(['windows']);
    expect(deriveVerifiedPlatforms(['unmatched.flatpak'], 'flathub')).toEqual(['linux']);
    expect(deriveVerifiedPlatforms(['unmatched.apk'], 'fdroid')).toEqual(['android']);
    expect(deriveVerifiedPlatforms([], 'homebrew-cask', matched)).toEqual([]);

    // Backward-compatible schema parsing when optional fields are omitted
    const parsedLegacy = CrossRegistryCheckSchema.parse({
      source: 'scoop',
      status: 'verified',
      upstreamVersion: '1.17.0',
      upstreamSha256: SHA_WIN,
      checkedAt: NOW,
    });
    expect(parsedLegacy.verifiedAssetNames).toBeUndefined();
    expect(parsedLegacy.verifiedPlatforms).toBeUndefined();
  });

  it('propagates matchedAssets into verifyCrossRegistry during syncSingleApp without extra network calls', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-v292-sync-'));
    tempDirs.push(dir);
    const denylist: Denylist = { blockedKeywords: [], blockedTopics: [], blockedRepos: [] };
    const brewIndex = parseHomebrewCasks([
      {
        token: 'localsend',
        version: '1.17.0',
        url: MAC_X64_URL,
        sha256: SHA_X64,
        variations: { arm64_sequoia: { url: MAC_ARM_URL, sha256: SHA_ARM } },
      },
    ]);
    const fetchedUrls: string[] = [];
    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url.endsWith('/repos/localsend/localsend')) {
        return new Response(
          JSON.stringify({
            id: 42,
            full_name: 'localsend/localsend',
            description: 'LAN file sharing',
            topics: [],
            owner: { id: 99, type: 'Organization', avatar_url: 'https://avatars.githubusercontent.com/u/99?v=4' },
            license: { spdx_id: 'MIT' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/releases/latest')) {
        return new Response(
          JSON.stringify({
            id: 100,
            tag_name: 'v1.17.0',
            published_at: NOW,
            html_url: 'https://github.com/localsend/localsend/releases/tag/v1.17.0',
            assets: RAW_ASSETS.map((a, idx) => ({
              id: idx + 1,
              name: a.name,
              browser_download_url: a.browserDownloadUrl,
              size: a.size,
              digest: a.digest,
            })),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    };

    const res = await syncSingleApp(
      { ...ENTRY, ecosystems: { homebrewCask: 'localsend' } },
      {
        rootDir: dir,
        denylist,
        crossRegistryIndex: { homebrewCasks: brewIndex, scoopManifests: new Map() },
        githubOpts: { fetchImpl: mockFetch },
        fetchImpl: mockFetch,
        skipIcons: true,
        skipAttestations: true,
        skipFlathubVerify: true,
        syncedAt: NOW,
      },
    );

    expect(fetchedUrls).toHaveLength(2);
    expect(res.entity.trust.tier).toBe('A');
    expect(res.entity.trust.crossRegistry).toHaveLength(1);
    expect(res.entity.trust.crossRegistry[0]?.verifiedAssetNames).toEqual([
      'LocalSend-1.17.0-macos-arm64.dmg',
      'LocalSend-1.17.0-macos-x64.dmg',
    ]);
    expect(res.entity.trust.crossRegistry[0]?.verifiedPlatforms).toEqual(['macos']);
  });
});

describe('v2.9.2 strict two-channel icon buffer gate', () => {
  it('passes valid PNG, JPEG, WebP, and GIF buffers through Channel 1 raster allowlist', async () => {
    const base = sharp({
      create: { width: 48, height: 48, channels: 4, background: { r: 42, g: 112, b: 200, alpha: 1 } },
    });
    const pngBuf = await base.clone().png().toBuffer();
    const jpegBuf = await base.clone().jpeg().toBuffer();
    const webpBuf = await base.clone().webp().toBuffer();
    const gifBuf = await base.clone().gif().toBuffer();

    for (const [label, buf] of [
      ['png', pngBuf],
      ['jpeg', jpegBuf],
      ['webp', webpBuf],
      ['gif', gifBuf],
    ] as const) {
      expect(isAllowedRasterBuffer(buf), label).toBe(true);
      expect(isAllowedIconBuffer(buf), label).toBe(true);
      expect(looksLikeUnsafeSvg(buf), label).toBe(false);
      const normalized = await normalizeBufferToWebp(buf);
      const meta = await sharp(normalized).metadata();
      expect(meta.format, label).toBe('webp');
      expect(meta.width, label).toBe(ICON_SIZE_PX);
      expect(meta.height, label).toBe(ICON_SIZE_PX);
    }

    // GIF87a header also recognized by Channel 1 allowlist
    const gif87aHeader = Buffer.from('47494638376101000100000000', 'hex');
    expect(isAllowedRasterBuffer(gif87aHeader)).toBe(true);
  });

  it('passes clean UTF-8 SVG (plain, <?xml?>, UTF-8 BOM, and internal <use href="#shape">)', async () => {
    const plainSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#1D4ED8"/></svg>',
      'utf8',
    );
    const xmlDeclSvg = Buffer.from(
      '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="24" fill="#059669"/></svg>',
      'utf8',
    );
    const leadingWhitespaceSvg = Buffer.from(
      '  \n\t<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#1D4ED8"/></svg>',
      'utf8',
    );
    const utf8BomSvg = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), plainSvg]);
    const internalUseSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="64" height="64"><defs><circle id="shape" cx="32" cy="32" r="20" fill="#7C3AED"/></defs><use href="#shape"/><use xlink:href="#shape"/></svg>',
      'utf8',
    );

    for (const [label, buf] of [
      ['plain', plainSvg],
      ['xmlDecl', xmlDeclSvg],
      ['leadingWhitespace', leadingWhitespaceSvg],
      ['utf8Bom', utf8BomSvg],
      ['internalUse', internalUseSvg],
    ] as const) {
      expect(isAllowedRasterBuffer(buf), label).toBe(false);
      expect(isSafeUtf8SvgBuffer(buf), label).toBe(true);
      expect(isAllowedIconBuffer(buf), label).toBe(true);
      expect(looksLikeUnsafeSvg(buf), label).toBe(false);
      const out = await normalizeBufferToWebp(buf);
      const meta = await sharp(out).metadata();
      expect(meta.format, label).toBe('webp');
      expect(meta.width, label).toBe(ICON_SIZE_PX);
    }
  });

  it('rejects UTF-16LE/BE BOM, UTF-32 BOM, BOM-less NUL-interleaved UTF-16, and gzipped SVGZ', async () => {
    const cleanSvgStr = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64"/></svg>';
    const utf16leBody = Buffer.from(cleanSvgStr, 'utf16le');
    const utf16leBom = Buffer.concat([Buffer.from([0xff, 0xfe]), utf16leBody]);
    const utf16beBody = Buffer.from(utf16leBody).swap16();
    const utf16beBom = Buffer.concat([Buffer.from([0xfe, 0xff]), utf16beBody]);
    const utf32beBom = Buffer.concat([Buffer.from([0x00, 0x00, 0xfe, 0xff]), Buffer.from(cleanSvgStr, 'utf8')]);
    const utf32leBom = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x00]), Buffer.from(cleanSvgStr, 'utf8')]);
    const svgz = gzipSync(Buffer.from(cleanSvgStr, 'utf8'));
    expect(svgz[0]).toBe(0x1f);
    expect(svgz[1]).toBe(0x8b);

    const cases: ReadonlyArray<[string, Buffer]> = [
      ['utf16le-bom', utf16leBom],
      ['utf16be-bom', utf16beBom],
      ['utf16le-bomless-nul', utf16leBody],
      ['utf16be-bomless-nul', utf16beBody],
      ['utf32be-bom', utf32beBom],
      ['utf32le-bom', utf32leBom],
      ['svgz-gzip', svgz],
    ];

    for (const [label, buf] of cases) {
      expect(isAllowedRasterBuffer(buf), label).toBe(false);
      expect(isSafeUtf8SvgBuffer(buf), label).toBe(false);
      expect(isAllowedIconBuffer(buf), label).toBe(false);
      expect(looksLikeUnsafeSvg(buf), label).toBe(true);
      await expect(normalizeBufferToWebp(buf), label).rejects.toThrow(/unsafe|invalid/i);
    }
  });

  it('rejects external <image>/<use>/<feImage> hrefs, XML/script/handler vectors, and unknown binaries', async () => {
    const vectorCases: ReadonlyArray<[string, Buffer]> = [
      [
        'image-https',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png" width="64" height="64"/></svg>', 'utf8'),
      ],
      [
        'use-xlink-file',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="file:///etc/passwd"/></svg>', 'utf8'),
      ],
      [
        'image-data-uri',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,iVBORw0KGgo="/></svg>', 'utf8'),
      ],
      [
        'use-remote-fragment',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.example/defs.svg#shape"/></svg>', 'utf8'),
      ],
      [
        'image-gt-in-attr',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image data-x=">" href="https://evil.example/x.png"/></svg>', 'utf8'),
      ],
      [
        'use-custom-ns-href',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/1999/xlink"><use x:href="file:///etc/passwd"/></svg>', 'utf8'),
      ],
      [
        'feimage-external',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><filter id="f"><feImage href="https://evil.example/x.png"/></filter></svg>', 'utf8'),
      ],
      [
        'doctype',
        Buffer.from('<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>', 'utf8'),
      ],
      [
        'xml-stylesheet',
        Buffer.from('<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="https://evil.example/s.xsl"?><svg xmlns="http://www.w3.org/2000/svg"/>', 'utf8'),
      ],
      [
        'event-handler',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>', 'utf8'),
      ],
      [
        'javascript-uri',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="10" height="10"/></a></svg>', 'utf8'),
      ],
      [
        'namespaced-script',
        Buffer.from('<svg xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(1)</s:script></svg>', 'utf8'),
      ],
      ['non-svg-xml', Buffer.from('<?xml version="1.0"?><plist version="1.0"/>', 'utf8')],
      ['pdf-header', Buffer.from('%PDF-1.7\n%binary payload\n', 'utf8')],
      ['pdf-svg-polyglot', Buffer.from('%PDF-1.7\n<svg xmlns="http://www.w3.org/2000/svg"/>', 'utf8')],
      ['ico-header', Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x10, 0x10])],
      ['tiff-le-header', Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00])],
      ['invalid-utf8', Buffer.from([0x3c, 0x73, 0x76, 0x67, 0xff, 0xfe, 0x3e])],
    ];

    for (const [label, buf] of vectorCases) {
      expect(isAllowedRasterBuffer(buf), label).toBe(false);
      expect(isSafeUtf8SvgBuffer(buf), label).toBe(false);
      expect(isAllowedIconBuffer(buf), label).toBe(false);
      expect(looksLikeUnsafeSvg(buf), label).toBe(true);
      await expect(normalizeBufferToWebp(buf), label).rejects.toThrow(/unsafe|invalid/i);
    }
  });
});
