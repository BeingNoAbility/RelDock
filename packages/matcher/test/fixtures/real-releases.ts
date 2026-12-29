import type { AssetOverrides, RawReleaseAsset } from '@reldock/schema';

export interface ReleaseTestCase {
  appId: string;
  repo: string;
  tag: string;
  assets: RawReleaseAsset[];
  assetOverrides?: AssetOverrides;
  /** Expected unique recommended filename per `${os}:${arch}` target */
  expectedRecommended: Record<string, string>;
  /** Filenames that MUST be dropped as noise or unsupported OS */
  expectedDropped: string[];
  /** Filenames that MUST NOT be recommended (e.g. portable, cli, unsigned, debug, zip fallback) */
  expectedNotRecommended?: string[];
}

function makeAssets(repo: string, tag: string, names: readonly string[]): RawReleaseAsset[] {
  return names.map((name, idx) => ({
    id: idx + 1,
    name,
    browserDownloadUrl: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(name)}`,
    size: 10_000_000 + idx * 1024,
    digest: `sha256:${(idx + 1).toString(16).padStart(64, 'a')}`,
  }));
}

export const REAL_RELEASE_CASES: readonly ReleaseTestCase[] = [
  {
    appId: 'localsend',
    repo: 'localsend/localsend',
    tag: 'v1.17.0',
    assets: makeAssets('localsend/localsend', 'v1.17.0', [
      'LocalSend-1.17.0-android-arm64v8.apk',
      'LocalSend-1.17.0-android-arm32v7.apk',
      'LocalSend-1.17.0-android-x86_64.apk',
      'LocalSend-1.17.0-macos.dmg',
      'LocalSend-1.17.0-windows-x86-64.exe',
      'LocalSend-1.17.0-windows-x86-64.zip',
      'LocalSend-1.17.0-linux-x86-64.AppImage',
      'LocalSend-1.17.0-linux-x86-64.deb',
      'LocalSend-1.17.0-linux-x86-64.tar.gz',
      'LocalSend-1.17.0-linux-arm-64.AppImage',
      'SHA256SUMS',
      'Source code (tar.gz)',
    ]),
    expectedRecommended: {
      'android:arm64': 'LocalSend-1.17.0-android-arm64v8.apk',
      'android:armv7': 'LocalSend-1.17.0-android-arm32v7.apk',
      'android:x64': 'LocalSend-1.17.0-android-x86_64.apk',
      'macos:universal': 'LocalSend-1.17.0-macos.dmg',
      'windows:x64': 'LocalSend-1.17.0-windows-x86-64.exe',
      'linux:x64': 'LocalSend-1.17.0-linux-x86-64.AppImage',
      'linux:arm64': 'LocalSend-1.17.0-linux-arm-64.AppImage',
    },
    expectedDropped: ['SHA256SUMS', 'Source code (tar.gz)'],
    expectedNotRecommended: [
      'LocalSend-1.17.0-windows-x86-64.zip',
      'LocalSend-1.17.0-linux-x86-64.deb',
      'LocalSend-1.17.0-linux-x86-64.tar.gz',
    ],
  },
  {
    appId: 'rustdesk',
    repo: 'rustdesk/rustdesk',
    tag: '1.3.8',
    assets: makeAssets('rustdesk/rustdesk', '1.3.8', [
      'rustdesk-1.3.8-x86_64.msi',
      'rustdesk-1.3.8-x86_64.exe',
      'rustdesk-1.3.8-sciter-x86_64.exe',
      'rustdesk-1.3.8-aarch64.dmg',
      'rustdesk-1.3.8-x86_64.dmg',
      'rustdesk-1.3.8-aarch64-signed.apk',
      'rustdesk-1.3.8-armv7-signed.apk',
      'rustdesk-1.3.8-universal-signed.apk',
      'rustdesk-1.3.8-x86_64.AppImage',
      'rustdesk-1.3.8-x86_64.deb',
      'rustdesk-1.3.8-0.x86_64.rpm',
      'rustdesk-1.3.8-x86_64.exe.sha256',
    ]),
    expectedRecommended: {
      'windows:x64': 'rustdesk-1.3.8-x86_64.msi',
      'macos:arm64': 'rustdesk-1.3.8-aarch64.dmg',
      'macos:x64': 'rustdesk-1.3.8-x86_64.dmg',
      'android:arm64': 'rustdesk-1.3.8-aarch64-signed.apk',
      'android:armv7': 'rustdesk-1.3.8-armv7-signed.apk',
      'android:universal': 'rustdesk-1.3.8-universal-signed.apk',
      'linux:x64': 'rustdesk-1.3.8-x86_64.AppImage',
    },
    expectedDropped: ['rustdesk-1.3.8-x86_64.exe.sha256'],
    expectedNotRecommended: [
      'rustdesk-1.3.8-x86_64.exe',
      'rustdesk-1.3.8-sciter-x86_64.exe',
      'rustdesk-1.3.8-x86_64.deb',
      'rustdesk-1.3.8-0.x86_64.rpm',
    ],
  },
  {
    appId: 'keepassxc',
    repo: 'keepassxreboot/keepassxc',
    tag: '2.7.9',
    assets: makeAssets('keepassxreboot/keepassxc', '2.7.9', [
      'KeePassXC-2.7.9-Win64.msi',
      'KeePassXC-2.7.9-Win64.zip',
      'KeePassXC-2.7.9-Win64.msi.DIGEST',
      'KeePassXC-2.7.9-Win64.msi.sig',
      'KeePassXC-2.7.9-arm64.dmg',
      'KeePassXC-2.7.9-x86_64.dmg',
      'KeePassXC-2.7.9-x86_64.AppImage',
      'KeePassXC-2.7.9-src.tar.xz',
      'KeePassXC-2.7.9-src.tar.xz.sig',
    ]),
    expectedRecommended: {
      'windows:x64': 'KeePassXC-2.7.9-Win64.msi',
      'macos:arm64': 'KeePassXC-2.7.9-arm64.dmg',
      'macos:x64': 'KeePassXC-2.7.9-x86_64.dmg',
      'linux:x64': 'KeePassXC-2.7.9-x86_64.AppImage',
    },
    expectedDropped: [
      'KeePassXC-2.7.9-Win64.msi.DIGEST',
      'KeePassXC-2.7.9-Win64.msi.sig',
      'KeePassXC-2.7.9-src.tar.xz',
      'KeePassXC-2.7.9-src.tar.xz.sig',
    ],
    expectedNotRecommended: ['KeePassXC-2.7.9-Win64.zip'],
  },
  {
    appId: 'syncthing',
    repo: 'syncthing/syncthing',
    tag: 'v1.29.2',
    assets: makeAssets('syncthing/syncthing', 'v1.29.2', [
      'syncthing-windows-amd64-v1.29.2.zip',
      'syncthing-windows-arm64-v1.29.2.zip',
      'syncthing-windows-386-v1.29.2.zip',
      'syncthing-macos-universal-v1.29.2.zip',
      'syncthing-linux-amd64-v1.29.2.tar.gz',
      'syncthing-linux-arm64-v1.29.2.tar.gz',
      'syncthing-freebsd-amd64-v1.29.2.tar.gz',
      'syncthing-openbsd-amd64-v1.29.2.tar.gz',
      'syncthing-source-v1.29.2.tar.gz',
      'sha256sum.txt.asc',
    ]),
    expectedRecommended: {
      'windows:x64': 'syncthing-windows-amd64-v1.29.2.zip',
      'windows:arm64': 'syncthing-windows-arm64-v1.29.2.zip',
      'windows:x86': 'syncthing-windows-386-v1.29.2.zip',
      'macos:universal': 'syncthing-macos-universal-v1.29.2.zip',
      'linux:x64': 'syncthing-linux-amd64-v1.29.2.tar.gz',
      'linux:arm64': 'syncthing-linux-arm64-v1.29.2.tar.gz',
    },
    expectedDropped: [
      'syncthing-freebsd-amd64-v1.29.2.tar.gz',
      'syncthing-openbsd-amd64-v1.29.2.tar.gz',
      'syncthing-source-v1.29.2.tar.gz',
      'sha256sum.txt.asc',
    ],
  },
  {
    appId: 'joplin',
    repo: 'laurent22/joplin',
    tag: 'v3.2.13',
    assets: makeAssets('laurent22/joplin', 'v3.2.13', [
      'Joplin-Setup-3.2.13.exe',
      'JoplinPortable.exe',
      'Joplin-3.2.13-arm64.DMG',
      'Joplin-3.2.13.dmg',
      'Joplin-3.2.13-arm64-mac.zip',
      'Joplin-3.2.13-mac.zip',
      'Joplin-3.2.13.AppImage',
      'latest.yml',
      'latest-mac.yml',
      'latest-linux.yml',
      'Joplin-3.2.13-arm64.DMG.blockmap',
    ]),
    expectedRecommended: {
      'windows:x64': 'Joplin-Setup-3.2.13.exe',
      'macos:arm64': 'Joplin-3.2.13-arm64.DMG',
      'macos:x64': 'Joplin-3.2.13.dmg',
      'linux:x64': 'Joplin-3.2.13.AppImage',
    },
    expectedDropped: [
      'latest.yml',
      'latest-mac.yml',
      'latest-linux.yml',
      'Joplin-3.2.13-arm64.DMG.blockmap',
    ],
    expectedNotRecommended: [
      'JoplinPortable.exe',
      'Joplin-3.2.13-arm64-mac.zip',
      'Joplin-3.2.13-mac.zip',
    ],
  },
  {
    appId: 'bruno',
    repo: 'usebruno/bruno',
    tag: 'v1.39.1',
    assets: makeAssets('usebruno/bruno', 'v1.39.1', [
      'bruno_1.39.1_x64_win.exe',
      'bruno_1.39.1_x64_win.zip',
      'bruno_1.39.1_arm64_dmg.dmg',
      'bruno_1.39.1_x64_dmg.dmg',
      'bruno_1.39.1_x86_64_linux.AppImage',
      'bruno_1.39.1_amd64_linux.deb',
      'bruno_1.39.1_x86_64_linux.rpm',
      'bruno_1.39.1_x64_win.exe.blockmap',
    ]),
    expectedRecommended: {
      'windows:x64': 'bruno_1.39.1_x64_win.exe',
      'macos:arm64': 'bruno_1.39.1_arm64_dmg.dmg',
      'macos:x64': 'bruno_1.39.1_x64_dmg.dmg',
      'linux:x64': 'bruno_1.39.1_x86_64_linux.AppImage',
    },
    expectedDropped: ['bruno_1.39.1_x64_win.exe.blockmap'],
    expectedNotRecommended: [
      'bruno_1.39.1_x64_win.zip',
      'bruno_1.39.1_amd64_linux.deb',
      'bruno_1.39.1_x86_64_linux.rpm',
    ],
  },
  {
    appId: 'lossless-cut',
    repo: 'mifi/lossless-cut',
    tag: 'v3.64.0',
    assets: makeAssets('mifi/lossless-cut', 'v3.64.0', [
      'LosslessCut-win-x64.7z',
      'LosslessCut-mac-arm64.dmg',
      'LosslessCut-mac-x64.dmg',
      'LosslessCut-linux-x86_64.AppImage',
      'LosslessCut-linux-arm64.tar.bz2',
      'LosslessCut-mac-arm64.dmg.blockmap',
    ]),
    expectedRecommended: {
      'windows:x64': 'LosslessCut-win-x64.7z',
      'macos:arm64': 'LosslessCut-mac-arm64.dmg',
      'macos:x64': 'LosslessCut-mac-x64.dmg',
      'linux:x64': 'LosslessCut-linux-x86_64.AppImage',
      'linux:arm64': 'LosslessCut-linux-arm64.tar.bz2',
    },
    expectedDropped: ['LosslessCut-mac-arm64.dmg.blockmap'],
  },
  {
    appId: 'handbrake',
    repo: 'HandBrake/HandBrake',
    tag: '1.9.2',
    assets: makeAssets('HandBrake/HandBrake', '1.9.2', [
      'HandBrake-1.9.2-x86_64-Win_GUI.exe',
      'HandBrake-1.9.2-arm64-Win_GUI.exe',
      'HandBrake-1.9.2-x86_64-Win_GUI.zip',
      'HandBrakeCLI-1.9.2-win-x86_64.zip',
      'HandBrake-1.9.2.dmg',
      'HandBrakeCLI-1.9.2.dmg',
      'HandBrake-1.9.2-x86_64.flatpak',
      'HandBrake-1.9.2-source.tar.bz2',
      'HandBrake-1.9.2-source.tar.bz2.sig',
    ]),
    expectedRecommended: {
      'windows:x64': 'HandBrake-1.9.2-x86_64-Win_GUI.exe',
      'windows:arm64': 'HandBrake-1.9.2-arm64-Win_GUI.exe',
      'macos:universal': 'HandBrake-1.9.2.dmg',
      'linux:x64': 'HandBrake-1.9.2-x86_64.flatpak',
    },
    expectedDropped: [
      'HandBrake-1.9.2-source.tar.bz2',
      'HandBrake-1.9.2-source.tar.bz2.sig',
    ],
    expectedNotRecommended: [
      'HandBrake-1.9.2-x86_64-Win_GUI.zip',
      'HandBrakeCLI-1.9.2-win-x86_64.zip',
      'HandBrakeCLI-1.9.2.dmg',
    ],
  },
  {
    appId: 'krita',
    repo: 'KDE/krita',
    tag: 'v5.2.9',
    assets: makeAssets('KDE/krita', 'v5.2.9', [
      'krita-x64-5.2.9-setup.exe',
      'krita-x64-5.2.9.zip',
      'krita-5.2.9.dmg',
      'krita-5.2.9-x86_64.appimage',
      'krita-5.2.9-arm64-v8a-release-signed.apk',
      'krita-5.2.9-x86_64.appimage.zsync',
    ]),
    expectedRecommended: {
      'windows:x64': 'krita-x64-5.2.9-setup.exe',
      'macos:universal': 'krita-5.2.9.dmg',
      'linux:x64': 'krita-5.2.9-x86_64.appimage',
      'android:arm64': 'krita-5.2.9-arm64-v8a-release-signed.apk',
    },
    expectedDropped: ['krita-5.2.9-x86_64.appimage.zsync'],
    expectedNotRecommended: ['krita-x64-5.2.9.zip'],
  },
  {
    appId: 'zed',
    repo: 'zed-industries/zed',
    tag: 'v0.177.8',
    assets: makeAssets('zed-industries/zed', 'v0.177.8', [
      'Zed-aarch64.dmg',
      'Zed-x86_64.dmg',
      'zed-linux-x86_64.tar.gz',
      'zed-linux-aarch64.tar.gz',
      'zed-remote-server-linux-x86_64.gz',
      'Zed-aarch64.dmg.dSYM.zip',
      'zed.spdx.json',
    ]),
    expectedRecommended: {
      'macos:arm64': 'Zed-aarch64.dmg',
      'macos:x64': 'Zed-x86_64.dmg',
      'linux:x64': 'zed-linux-x86_64.tar.gz',
      'linux:arm64': 'zed-linux-aarch64.tar.gz',
    },
    expectedDropped: ['Zed-aarch64.dmg.dSYM.zip', 'zed.spdx.json'],
    expectedNotRecommended: ['zed-remote-server-linux-x86_64.gz'],
  },
  {
    appId: 'thunderbird',
    repo: 'thunderbird/thunderbird-android',
    tag: 'v8.2',
    assets: makeAssets('thunderbird/thunderbird-android', 'v8.2', [
      'Thunderbird Setup 128.8.0esr.exe',
      'Thunderbird 128.8.0esr.dmg',
      'thunderbird-128.8.0esr-linux-x86_64.tar.xz',
      'thunderbird-8.2-arm64-v8a-foss.apk',
      'thunderbird-8.2-arm64-v8a.apk',
      'thunderbird-8.2-universal-foss.apk',
      'thunderbird-8.2-arm64-v8a-debug.apk',
      'thunderbird-8.2.intoto.jsonl',
    ]),
    expectedRecommended: {
      'windows:x64': 'Thunderbird Setup 128.8.0esr.exe',
      'macos:universal': 'Thunderbird 128.8.0esr.dmg',
      'linux:x64': 'thunderbird-128.8.0esr-linux-x86_64.tar.xz',
      'android:arm64': 'thunderbird-8.2-arm64-v8a-foss.apk',
      'android:universal': 'thunderbird-8.2-universal-foss.apk',
    },
    expectedDropped: ['thunderbird-8.2.intoto.jsonl'],
    expectedNotRecommended: [
      'thunderbird-8.2-arm64-v8a.apk',
      'thunderbird-8.2-arm64-v8a-debug.apk',
    ],
  },
  {
    appId: 'bitwarden',
    repo: 'bitwarden/clients',
    tag: 'desktop-v2025.2.0',
    assets: makeAssets('bitwarden/clients', 'desktop-v2025.2.0', [
      'Bitwarden-Installer-2025.2.0.exe',
      'Bitwarden-Portable-2025.2.0.exe',
      'Bitwarden-2025.2.0-arm64.dmg',
      'Bitwarden-2025.2.0-x64.dmg',
      'Bitwarden-2025.2.0-universal.dmg',
      'Bitwarden-2025.2.0-x86_64.AppImage',
      'Bitwarden-2025.2.0-amd64.deb',
      'Bitwarden-2025.2.0-x86_64.rpm',
      'com.x8bit.bitwarden-fdroid.apk',
      'com.x8bit.bitwarden.apk',
      'Bitwarden-2025.2.0.exe.minisig',
    ]),
    expectedRecommended: {
      'windows:x64': 'Bitwarden-Installer-2025.2.0.exe',
      'macos:arm64': 'Bitwarden-2025.2.0-arm64.dmg',
      'macos:x64': 'Bitwarden-2025.2.0-x64.dmg',
      'macos:universal': 'Bitwarden-2025.2.0-universal.dmg',
      'linux:x64': 'Bitwarden-2025.2.0-x86_64.AppImage',
      'android:universal': 'com.x8bit.bitwarden-fdroid.apk',
    },
    expectedDropped: ['Bitwarden-2025.2.0.exe.minisig'],
    expectedNotRecommended: [
      'Bitwarden-Portable-2025.2.0.exe',
      'Bitwarden-2025.2.0-amd64.deb',
      'Bitwarden-2025.2.0-x86_64.rpm',
      'com.x8bit.bitwarden.apk',
    ],
  },
  {
    appId: 'immich',
    repo: 'immich-app/immich',
    tag: 'v1.129.0',
    assets: makeAssets('immich-app/immich', 'v1.129.0', [
      'app-arm64-v8a-release.apk',
      'app-armeabi-v7a-release.apk',
      'app-x86_64-release.apk',
      'app-universal-release.apk',
      'app-arm64-v8a-unsigned.apk',
      'app-release.aab',
      'immich-sbom.cdx.json',
    ]),
    expectedRecommended: {
      'android:arm64': 'app-arm64-v8a-release.apk',
      'android:armv7': 'app-armeabi-v7a-release.apk',
      'android:x64': 'app-x86_64-release.apk',
      'android:universal': 'app-universal-release.apk',
    },
    expectedDropped: ['app-release.aab', 'immich-sbom.cdx.json'],
    expectedNotRecommended: ['app-arm64-v8a-unsigned.apk'],
  },
  {
    appId: 'audacity',
    repo: 'audacity/audacity',
    tag: 'Audacity-3.7.1',
    assets: makeAssets('audacity/audacity', 'Audacity-3.7.1', [
      'audacity-win-3.7.1-64bit.exe',
      'audacity-win-3.7.1-32bit.exe',
      'audacity-win-3.7.1-64bit.zip',
      'audacity-macOS-3.7.1-arm64.dmg',
      'audacity-macOS-3.7.1-x86_64.dmg',
      'audacity-macOS-3.7.1-universal.dmg',
      'audacity-linux-3.7.1-x64-22.04.AppImage',
      'audacity-sources-3.7.1.tar.gz',
      'audacity-win-3.7.1-64bit.pdb',
    ]),
    expectedRecommended: {
      'windows:x64': 'audacity-win-3.7.1-64bit.exe',
      'windows:x86': 'audacity-win-3.7.1-32bit.exe',
      'macos:arm64': 'audacity-macOS-3.7.1-arm64.dmg',
      'macos:x64': 'audacity-macOS-3.7.1-x86_64.dmg',
      'macos:universal': 'audacity-macOS-3.7.1-universal.dmg',
      'linux:x64': 'audacity-linux-3.7.1-x64-22.04.AppImage',
    },
    expectedDropped: ['audacity-sources-3.7.1.tar.gz', 'audacity-win-3.7.1-64bit.pdb'],
    expectedNotRecommended: ['audacity-win-3.7.1-64bit.zip'],
  },
  {
    appId: 'shotcut',
    repo: 'mltframework/shotcut',
    tag: 'v25.01.25',
    assets: makeAssets('mltframework/shotcut', 'v25.01.25', [
      'shotcut-win64-250125.exe',
      'shotcut-win64-250125.zip',
      'shotcut-macos-250125.dmg',
      'shotcut-linux-x86_64-250125.AppImage',
      'shotcut-linux-x86_64-250125.txz',
      'sha256sums.txt',
    ]),
    expectedRecommended: {
      'windows:x64': 'shotcut-win64-250125.exe',
      'macos:universal': 'shotcut-macos-250125.dmg',
      'linux:x64': 'shotcut-linux-x86_64-250125.AppImage',
    },
    expectedDropped: ['sha256sums.txt'],
    expectedNotRecommended: [
      'shotcut-win64-250125.zip',
      'shotcut-linux-x86_64-250125.txz',
    ],
  },
  {
    appId: 'freecad',
    repo: 'FreeCAD/FreeCAD',
    tag: '1.0.0',
    assets: makeAssets('FreeCAD/FreeCAD', '1.0.0', [
      'FreeCAD_1.0.0-conda-Windows-x86_64-installer-1.exe',
      'FreeCAD_1.0.0-conda-Windows-x86_64-py311.7z',
      'FreeCAD_1.0.0-conda-macOS-arm64-py311.dmg',
      'FreeCAD_1.0.0-conda-macOS-x86_64-py311.dmg',
      'FreeCAD_1.0.0-conda-Linux-x86_64-py311.AppImage',
      'FreeCAD_1.0.0-conda-Linux-aarch64-py311.AppImage',
      'FreeCAD_1.0.0-conda-Linux-x86_64-py311.AppImage.zsync',
      'FreeCAD_1.0.0-conda-Windows-x86_64-installer-1.exe-SHA256.txt',
    ]),
    expectedRecommended: {
      'windows:x64': 'FreeCAD_1.0.0-conda-Windows-x86_64-installer-1.exe',
      'macos:arm64': 'FreeCAD_1.0.0-conda-macOS-arm64-py311.dmg',
      'macos:x64': 'FreeCAD_1.0.0-conda-macOS-x86_64-py311.dmg',
      'linux:x64': 'FreeCAD_1.0.0-conda-Linux-x86_64-py311.AppImage',
      'linux:arm64': 'FreeCAD_1.0.0-conda-Linux-aarch64-py311.AppImage',
    },
    expectedDropped: [
      'FreeCAD_1.0.0-conda-Linux-x86_64-py311.AppImage.zsync',
      'FreeCAD_1.0.0-conda-Windows-x86_64-installer-1.exe-SHA256.txt',
    ],
    expectedNotRecommended: ['FreeCAD_1.0.0-conda-Windows-x86_64-py311.7z'],
  },
];

export interface BenchmarkSummary {
  totalAssets: number;
  totalChecks: number;
  passedChecks: number;
  accuracy: number;
  perApp: Array<{
    appId: string;
    repo: string;
    assetCount: number;
    checksPassed: number;
    checksTotal: number;
    recommendedCount: number;
    droppedCount: number;
    failures: string[];
  }>;
}
