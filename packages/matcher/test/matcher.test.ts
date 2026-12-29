import { describe, expect, it } from 'vitest';
import {
  RECOMMENDATION_THRESHOLD,
  classifyAsset,
  getDropReason,
  isNoiseAsset,
  matchReleaseAssets,
} from '../src/index.js';
import { REAL_RELEASE_CASES } from './fixtures/real-releases.js';

describe('packages/matcher — noise filter (Drop List)', () => {
  const noiseFiles = [
    'app.sha256',
    'app.sha512',
    'app.md5',
    'app.sig',
    'app.asc',
    'app.minisig',
    'app.sbom',
    'app.spdx.json',
    'app.intoto.jsonl',
    'app.dmg.blockmap',
    'app.AppImage.zsync',
    'latest.yml',
    'latest-mac.yml',
    'latest-linux.yml',
    'App.dSYM.zip',
    'app.pdb',
    'Source code (zip)',
    'Source code (tar.gz)',
    'RELEASES',
    'App-1.0.0-full.nupkg',
    'app-release.aab',
    'syncthing-freebsd-amd64-v1.29.2.tar.gz',
    'LosslessCut-DONT-USE-THIS-FILE.pkg',
    'LosslessCut-DONT-USE-THIS-FILE.appx',
    'OBS-Studio-31.0.2-Windows-x64-PDBs.zip',
    'sunshine_2026.914.233613_alpine3.24_aarch64.apk',
    'tool-1.2.0-openwrt-x86_64.apk',
  ];

  it.each(noiseFiles)('drops noise/non-target asset: %s', (filename) => {
    expect(isNoiseAsset(filename)).toBe(true);
  });

  const validFiles = [
    'LocalSend-1.17.0-android-arm64v8.apk',
    'LocalSend-1.17.0-macos.dmg',
    'KeePassXC-2.7.9-Win64.msi',
    'syncthing-linux-amd64-v1.29.2.tar.gz',
    'FreeCAD_1.0.0-conda-Linux-x86_64-py311.AppImage',
  ];

  it.each(validFiles)('retains installable binary asset: %s', (filename) => {
    expect(isNoiseAsset(filename)).toBe(false);
  });

  it('drops Alpine and OpenWrt Linux .apk packages as non-android-apk without touching Android APKs', () => {
    expect(getDropReason('sunshine_2026.914.233613_alpine3.24_aarch64.apk')).toBe(
      'non-android-apk',
    );
    expect(getDropReason('router-pkg-OpenWrt-aarch64.apk')).toBe('non-android-apk');
    expect(getDropReason('immich-1.132.0-arm64-v8a.apk')).toBeNull();
    expect(getDropReason('AlpineWeather-1.0.0-universal.apk')).toBeNull();

    const sunshine = matchReleaseAssets([
      {
        name: 'sunshine_2026.914.233613_alpine3.24_aarch64.apk',
        browserDownloadUrl: 'https://github.com/SunshineStream/Sunshine/releases/download/v1/sunshine_2026.914.233613_alpine3.24_aarch64.apk',
        size: 12_000_000,
      },
      {
        name: 'sunshine-windows-installer.exe',
        browserDownloadUrl: 'https://github.com/SunshineStream/Sunshine/releases/download/v1/sunshine-windows-installer.exe',
        size: 25_000_000,
      },
    ]);
    expect(sunshine.dropped).toContainEqual({
      name: 'sunshine_2026.914.233613_alpine3.24_aarch64.apk',
      reason: 'non-android-apk',
    });
    expect(Object.keys(sunshine.recommendedByTarget).some((k) => k.startsWith('android:'))).toBe(
      false,
    );
  });
});

describe('packages/matcher — overrides & threshold gates', () => {
  it('prioritizes assetOverrides regex over heuristic scoring', () => {
    const result = matchReleaseAssets(
      [
        {
          name: 'weird-custom-bundle-foo.bin',
          browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/weird-custom-bundle-foo.bin',
          size: 12_000_000,
        },
        {
          name: 'app-v1-linux-x86_64.AppImage',
          browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/app-v1-linux-x86_64.AppImage',
          size: 15_000_000,
        },
      ],
      {
        assetOverrides: {
          'linux-x64': 'weird-custom-bundle-foo\\.bin$',
        },
      },
    );

    const rec = result.recommendedByTarget['linux:x64'];
    expect(rec?.name).toBe('weird-custom-bundle-foo.bin');
    expect(rec?.matchedBy).toBe('override');
    expect(rec?.score).toBe(1);
    expect(rec?.recommended).toBe(true);
  });

  it('supports OS-only assetOverrides and handles Electron win32-x64 naming cleanly', () => {
    const androidRes = matchReleaseAssets(
      [
        {
          name: 'custom-pkg-arm64.apk',
          browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/custom-pkg-arm64.apk',
          size: 9_000_000,
        },
      ],
      { assetOverrides: { android: '.*arm64.*\\.apk$' } },
    );
    expect(androidRes.recommendedByTarget['android:arm64']?.matchedBy).toBe('override');

    const electronRes = matchReleaseAssets([
      {
        name: 'electron-app-win32-x64.zip',
        browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/electron-app-win32-x64.zip',
        size: 50_000_000,
      },
    ]);
    expect(electronRes.recommendedByTarget['windows:x64']?.name).toBe('electron-app-win32-x64.zip');
  });

  it('emits unmatchedOverrides warnings when an override matches 0 assets', () => {
    const res = matchReleaseAssets(
      [
        {
          name: 'app-1.0.0-linux-x86_64.AppImage',
          browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/app-1.0.0-linux-x86_64.AppImage',
          size: 20_000_000,
        },
      ],
      {
        assetOverrides: {
          'macos-arm64': '^nonexistent-.*\\.dmg$',
        },
      },
    );
    expect(res.unmatchedOverrides).toEqual(['macos-arm64']);
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('macos-arm64');
  });

  it('natively handles tar.zst, txz, Apple/arm/woa64/win_ARM, UserSetup, no-installer, libre, and mixed CLI/GUI releases without overrides', () => {
    const make = (name: string) => ({
      name,
      browserDownloadUrl: `https://github.com/org/app/releases/download/v1/${encodeURIComponent(name)}`,
      size: 15_000_000,
    });

    const ollama = matchReleaseAssets([
      make('Ollama.dmg'),
      make('OllamaSetup.exe'),
      make('ollama-linux-amd64.tar.zst'),
      make('ollama-linux-arm64.tar.zst'),
    ]);
    expect(ollama.recommendedByTarget['macos:universal']?.name).toBe('Ollama.dmg');
    expect(ollama.recommendedByTarget['windows:x64']?.name).toBe('OllamaSetup.exe');
    expect(ollama.recommendedByTarget['linux:x64']?.format).toBe('tar.zst');
    expect(ollama.recommendedByTarget['linux:arm64']?.name).toBe('ollama-linux-arm64.tar.zst');

    const calibre = matchReleaseAssets([
      make('calibre-7.24.0.dmg'),
      make('calibre-64bit-7.24.0.msi'),
      make('calibre-arm64-7.24.0.msi'),
      make('calibre-7.24.0-x86_64.txz'),
      make('calibre-7.24.0-arm64.txz'),
    ]);
    expect(calibre.recommendedByTarget['linux:x64']?.format).toBe('txz');
    expect(calibre.recommendedByTarget['linux:arm64']?.name).toBe('calibre-7.24.0-arm64.txz');
    expect(calibre.recommendedByTarget['windows:x64']?.name).toBe('calibre-64bit-7.24.0.msi');

    const obsAndOnlyOffice = matchReleaseAssets([
      make('OBS-Studio-31.0-macOS-Apple.dmg'),
      make('OBS-Studio-31.0-macOS-Intel.dmg'),
      make('OBS-Studio-31.0-Windows-x64-PDBs.zip'),
      make('OBS-Studio-31.0-Windows-x64-Installer.exe'),
    ]);
    expect(obsAndOnlyOffice.recommendedByTarget['macos:arm64']?.name).toBe('OBS-Studio-31.0-macOS-Apple.dmg');
    expect(obsAndOnlyOffice.recommendedByTarget['macos:x64']?.name).toBe('OBS-Studio-31.0-macOS-Intel.dmg');
    expect(obsAndOnlyOffice.dropped.some((d) => d.name.includes('PDBs.zip'))).toBe(true);

    const onlyoffice = matchReleaseAssets([
      make('ONLYOFFICE-arm.dmg'),
      make('ONLYOFFICE-x86_64.dmg'),
    ]);
    expect(onlyoffice.recommendedByTarget['macos:arm64']?.name).toBe('ONLYOFFICE-arm.dmg');

    const armWin = matchReleaseAssets([
      make('darktable-5.0.0-win64.exe'),
      make('darktable-5.0.0-woa64.exe'),
    ]);
    expect(armWin.recommendedByTarget['windows:arm64']?.name).toBe('darktable-5.0.0-woa64.exe');

    const drawio = matchReleaseAssets([
      make('draw.io-26.0.0-windows-installer.exe'),
      make('draw.io-26.0.0-windows-no-installer.exe'),
    ]);
    expect(drawio.recommendedByTarget['windows:x64']?.name).toBe('draw.io-26.0.0-windows-installer.exe');

    const vscodium = matchReleaseAssets([
      make('VSCodiumSetup-x64-1.97.0.exe'),
      make('VSCodiumUserSetup-x64-1.97.0.exe'),
    ]);
    expect(vscodium.recommendedByTarget['windows:x64']?.name).toBe('VSCodiumUserSetup-x64-1.97.0.exe');

    const kopia = matchReleaseAssets([
      make('KopiaUI-0.19.0-arm64.dmg'),
      make('KopiaUI-0.19.0.dmg'),
      make('KopiaUI-Setup-0.19.0.exe'),
      make('KopiaUI-0.19.0.AppImage'),
      make('kopia-0.19.0-windows-x64.zip'),
      make('kopia-0.19.0-linux-x64.tar.gz'),
    ]);
    expect(kopia.recommendedByTarget['macos:x64']?.name).toBe('KopiaUI-0.19.0.dmg');
    expect(kopia.recommendedByTarget['windows:x64']?.name).toBe('KopiaUI-Setup-0.19.0.exe');
    expect(kopia.recommendedByTarget['linux:x64']?.name).toBe('KopiaUI-0.19.0.AppImage');

    const keepassdx = matchReleaseAssets([
      make('KeePassDX-4.1.0-free.apk'),
      make('KeePassDX-4.1.0-libre.apk'),
    ]);
    expect(keepassdx.recommendedByTarget['android:universal']?.name).toBe('KeePassDX-4.1.0-libre.apk');

    const obtainium = matchReleaseAssets([
      make('app-arm64-v8a-release.apk'),
      make('app-release.apk'),
    ]);
    expect(obtainium.recommendedByTarget['android:arm64']?.name).toBe('app-arm64-v8a-release.apk');
    expect(obtainium.recommendedByTarget['android:universal']?.name).toBe('app-release.apk');
  });

  it('recognizes mixed-case Setup/Installer tokens so installers beat bare portable .exe files', () => {
    const make = (name: string) => ({
      name,
      browserDownloadUrl: `https://github.com/org/app/releases/download/v1/${encodeURIComponent(name)}`,
      size: 18_000_000,
    });

    expect(classifyAsset('ExHyperV_V1.5.2_Setup_arm64.exe').explicitInstaller).toBe(true);
    expect(classifyAsset('ExHyperV_V1.5.2_arm64.exe').explicitInstaller).toBe(false);

    const exhyperv = matchReleaseAssets([
      make('ExHyperV_V1.5.2_arm64.exe'),
      make('ExHyperV_V1.5.2_Setup_arm64.exe'),
      make('ExHyperV_V1.5.2_x64.exe'),
      make('ExHyperV_V1.5.2_Setup_x64.exe'),
    ]);
    expect(exhyperv.recommendedByTarget['windows:arm64']?.name).toBe(
      'ExHyperV_V1.5.2_Setup_arm64.exe',
    );
    expect(exhyperv.recommendedByTarget['windows:x64']?.name).toBe(
      'ExHyperV_V1.5.2_Setup_x64.exe',
    );
  });

  it('matches macOS .tar.gz and .tgz sole archives without disrupting .dmg/.pkg/.zip priority', () => {
    const make = (name: string) => ({
      name,
      browserDownloadUrl: `https://github.com/org/app/releases/download/v1/${encodeURIComponent(name)}`,
      size: 14_000_000,
    });

    const scrcpy = matchReleaseAssets([
      make('scrcpy-macos-aarch64-v5.2.tar.gz'),
      make('scrcpy-macos-x86_64-v5.2.tar.gz'),
      make('scrcpy-win64-v5.2.zip'),
      make('scrcpy-linux-x86_64-v5.2.tar.gz'),
    ]);
    expect(scrcpy.recommendedByTarget['macos:arm64']?.name).toBe(
      'scrcpy-macos-aarch64-v5.2.tar.gz',
    );
    expect(scrcpy.recommendedByTarget['macos:x64']?.name).toBe(
      'scrcpy-macos-x86_64-v5.2.tar.gz',
    );

    const tgzOnly = matchReleaseAssets([make('tool-macos-arm64-v1.0.tgz')]);
    expect(tgzOnly.recommendedByTarget['macos:arm64']?.name).toBe('tool-macos-arm64-v1.0.tgz');

    const withDmgAndPkg = matchReleaseAssets([
      make('App-1.0-macos-arm64.tar.gz'),
      make('App-1.0-macos-arm64.dmg'),
      make('App-1.0-macos-x64.tar.gz'),
      make('App-1.0-macos-x64.pkg'),
    ]);
    expect(withDmgAndPkg.recommendedByTarget['macos:arm64']?.name).toBe('App-1.0-macos-arm64.dmg');
    expect(withDmgAndPkg.recommendedByTarget['macos:x64']?.name).toBe('App-1.0-macos-x64.pkg');
  });

  it('penalizes uppercase CLI tarballs and denies sole-archive boost when native universal or arch-specific installers cover the OS', () => {
    const make = (name: string) => ({
      name,
      browserDownloadUrl: `https://github.com/org/app/releases/download/v1/${encodeURIComponent(name)}`,
      size: 16_000_000,
    });

    expect(classifyAsset('LocalSend-CLI-1.19.1-macos-arm-64.tar.gz').variant).toBe('cli');
    expect(classifyAsset('LocalSend-CLI-1.19.1-macos-x86-64.tar.gz').variant).toBe('cli');
    expect(classifyAsset('HandBrakeCLI-1.9.2.dmg').variant).toBe('cli');

    const localsend = matchReleaseAssets([
      make('LocalSend-1.19.1.dmg'),
      make('LocalSend-CLI-1.19.1-macos-arm-64.tar.gz'),
      make('LocalSend-CLI-1.19.1-macos-x86-64.tar.gz'),
    ]);
    expect(Object.keys(localsend.recommendedByTarget)).toEqual(['macos:universal']);
    expect(localsend.recommendedByTarget['macos:universal']?.name).toBe('LocalSend-1.19.1.dmg');
    expect(localsend.recommendedByTarget['macos:arm64']).toBeUndefined();
    expect(localsend.recommendedByTarget['macos:x64']).toBeUndefined();

    const universalDmgCoversArchArchive = matchReleaseAssets([
      make('App-1.0.dmg'),
      make('App-1.0-macos-arm64.tar.gz'),
    ]);
    expect(Object.keys(universalDmgCoversArchArchive.recommendedByTarget)).toEqual([
      'macos:universal',
    ]);
    expect(universalDmgCoversArchArchive.recommendedByTarget['macos:universal']?.name).toBe(
      'App-1.0.dmg',
    );
    expect(universalDmgCoversArchArchive.recommendedByTarget['macos:arm64']).toBeUndefined();

    const kopia = matchReleaseAssets([
      make('KopiaUI-0.23.1-arm64.dmg'),
      make('KopiaUI-0.23.1.dmg'),
      make('kopia-0.23.1-macOS-universal.tar.gz'),
    ]);
    expect(Object.keys(kopia.recommendedByTarget).sort()).toEqual(['macos:arm64', 'macos:x64']);
    expect(kopia.recommendedByTarget['macos:arm64']?.name).toBe('KopiaUI-0.23.1-arm64.dmg');
    expect(kopia.recommendedByTarget['macos:x64']?.name).toBe('KopiaUI-0.23.1.dmg');
    expect(kopia.recommendedByTarget['macos:universal']).toBeUndefined();

    const scrcpy = matchReleaseAssets([make('scrcpy-macos-aarch64-v5.2.tar.gz')]);
    expect(scrcpy.recommendedByTarget['macos:arm64']?.name).toBe(
      'scrcpy-macos-aarch64-v5.2.tar.gz',
    );
  });

  it('refuses to recommend assets below the 0.85 confidence threshold', () => {
    const result = matchReleaseAssets([
      {
        name: 'app-arm64-v8a-unsigned.apk',
        browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/app-arm64-v8a-unsigned.apk',
        size: 8_000_000,
      },
      {
        name: 'app-arm64-v8a-debug.apk',
        browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/app-arm64-v8a-debug.apk',
        size: 8_500_000,
      },
    ]);

    expect(result.recommendedByTarget['android:arm64']).toBeUndefined();
    const group = result.groups.find((g) => g.os === 'android' && g.arch === 'arm64');
    expect(group?.recommended).toBeNull();
    expect(group?.alternatives).toHaveLength(2);
    expect(group?.alternatives.every((a) => a.score < RECOMMENDATION_THRESHOLD)).toBe(true);
  });

  it('selects exactly one recommended asset per (os, arch) and folds variants into alternatives', () => {
    const result = matchReleaseAssets([
      {
        name: 'App-1.0.0-linux-x86_64.AppImage',
        browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/App-1.0.0-linux-x86_64.AppImage',
        size: 30_000_000,
      },
      {
        name: 'App-1.0.0-linux-amd64.deb',
        browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/App-1.0.0-linux-amd64.deb',
        size: 25_000_000,
      },
      {
        name: 'App-1.0.0-linux-x86_64.rpm',
        browserDownloadUrl: 'https://github.com/org/app/releases/download/v1/App-1.0.0-linux-x86_64.rpm',
        size: 25_000_000,
      },
    ]);

    const group = result.groups.find((g) => g.os === 'linux' && g.arch === 'x64');
    expect(group?.recommended?.name).toBe('App-1.0.0-linux-x86_64.AppImage');
    expect(group?.alternatives.map((a) => a.name)).toEqual([
      'App-1.0.0-linux-amd64.deb',
      'App-1.0.0-linux-x86_64.rpm',
    ]);
    const recommendedCount = result.matched.filter((m) => m.recommended).length;
    expect(recommendedCount).toBe(1);
  });
});

describe('packages/matcher — 16 real-world open-source releases (120+ assets, >=95% accuracy)', () => {
  const totalAssets = REAL_RELEASE_CASES.reduce((sum, c) => sum + c.assets.length, 0);

  it('contains at least 60 real-world release filenames across 16+ apps', () => {
    expect(REAL_RELEASE_CASES.length).toBeGreaterThanOrEqual(16);
    expect(totalAssets).toBeGreaterThanOrEqual(60);
  });

  for (const testCase of REAL_RELEASE_CASES) {
    it(`matches ${testCase.appId} (${testCase.assets.length} assets)`, () => {
      const result = matchReleaseAssets(testCase.assets, {
        assetOverrides: testCase.assetOverrides,
      });

      const droppedNames = new Set(result.dropped.map((d) => d.name));
      for (const expectedDrop of testCase.expectedDropped) {
        expect(droppedNames.has(expectedDrop), `expected dropped: ${expectedDrop}`).toBe(true);
      }

      for (const [target, expectedFile] of Object.entries(testCase.expectedRecommended)) {
        expect(
          result.recommendedByTarget[target]?.name,
          `target ${target} in ${testCase.appId}`,
        ).toBe(expectedFile);
      }

      const recommendedSet = new Set(
        Object.values(result.recommendedByTarget).map((item) => item.name),
      );
      for (const nonRec of testCase.expectedNotRecommended ?? []) {
        expect(recommendedSet.has(nonRec), `must not recommend: ${nonRec}`).toBe(false);
      }
    });
  }

  it('achieves >= 95% aggregate recommendation & noise-filtering accuracy', () => {
    let totalChecks = 0;
    let passedChecks = 0;

    for (const testCase of REAL_RELEASE_CASES) {
      const result = matchReleaseAssets(testCase.assets, {
        assetOverrides: testCase.assetOverrides,
      });
      const droppedNames = new Set(result.dropped.map((d) => d.name));
      const recommendedSet = new Set(
        Object.values(result.recommendedByTarget).map((item) => item.name),
      );

      for (const [target, expectedFile] of Object.entries(testCase.expectedRecommended)) {
        totalChecks += 1;
        if (result.recommendedByTarget[target]?.name === expectedFile) {
          passedChecks += 1;
        }
      }
      for (const expectedDrop of testCase.expectedDropped) {
        totalChecks += 1;
        if (droppedNames.has(expectedDrop)) {
          passedChecks += 1;
        }
      }
      for (const nonRec of testCase.expectedNotRecommended ?? []) {
        totalChecks += 1;
        if (!recommendedSet.has(nonRec)) {
          passedChecks += 1;
        }
      }
    }

    const accuracy = passedChecks / totalChecks;
    expect(totalChecks).toBeGreaterThanOrEqual(90);
    expect(accuracy).toBeGreaterThanOrEqual(0.95);
  });
});
