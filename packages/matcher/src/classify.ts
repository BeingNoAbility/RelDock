import type {
  InstallMode,
  PackageFormat,
  PlatformArch,
  PlatformOs,
} from '@reldock/schema';

const FORMAT_RULES: ReadonlyArray<readonly [RegExp, PackageFormat]> = [
  [/\.appimage$/i, 'appimage'],
  [/\.(?:tar\.gz|tgz)$/i, 'tar.gz'],
  [/\.tar\.xz$/i, 'tar.xz'],
  [/\.txz$/i, 'txz'],
  [/\.tar\.zst$/i, 'tar.zst'],
  [/\.(?:tar\.bz2|tbz2?)$/i, 'tar.bz2'],
  [/\.apk$/i, 'apk'],
  [/\.dmg$/i, 'dmg'],
  [/\.pkg$/i, 'pkg'],
  [/\.msix(?:bundle)?$/i, 'msix'],
  [/\.msi$/i, 'msi'],
  [/\.exe$/i, 'exe'],
  [/\.deb$/i, 'deb'],
  [/\.rpm$/i, 'rpm'],
  [/\.flatpak$/i, 'flatpak'],
  [/\.7z$/i, '7z'],
  [/\.zip$/i, 'zip'],
];

const STRICT_FORMAT_OS: Partial<Record<PackageFormat, PlatformOs>> = {
  apk: 'android',
  dmg: 'macos',
  pkg: 'macos',
  msi: 'windows',
  msix: 'windows',
  exe: 'windows',
  appimage: 'linux',
  deb: 'linux',
  rpm: 'linux',
  flatpak: 'linux',
};

const FALLBACK_FORMAT_OS: Partial<Record<PackageFormat, PlatformOs>> = {
  txz: 'linux',
  'tar.zst': 'linux',
};

const EXPLICIT_OS_RULES: ReadonlyArray<readonly [RegExp, PlatformOs]> = [
  [/(?:^|[-_.\s])android(?:[-_.\s]|$)/i, 'android'],
  [/(?:^|[-_.\s])(?:macos\d*|mac|osx|darwin)(?:[-_.\s]|$)/i, 'macos'],
  [/(?:^|[-_.\s])(?:windows|win64|win32|win[-_]?arm(?:64)?|woa64|win)(?:[-_.\s]|$)/i, 'windows'],
  [/(?:^|[-_.\s])(?:linux|anylinux|ubuntu|debian|fedora|archlinux)(?:[-_.\s]|$)/i, 'linux'],
];

const ARCH_RULES: ReadonlyArray<readonly [RegExp, PlatformArch]> = [
  [/(?:^|[-_.\s])(?:universal2?|all[-_]?arch|allabi|fat)(?:[-_.\s]|$)/i, 'universal'],
  [
    /(?:^|[-_.\s])(?:arm64[-_]?v8a?|arm[-_]?64|aarch64|apple[-_]?silicon|silicon|apple|woa64|win[-_]?arm(?:64)?)(?:[-_.\s]|$)/i,
    'arm64',
  ],
  [/(?:^|[-_.\s])(?:armeabi[-_]?v7a?|arm32v7|armv7a?|armhf|arm32)(?:[-_.\s]|$)/i, 'armv7'],
  [/(?:^|[-_.\s])(?:x86[-_]?64|amd64|x64|64[-_]?bit|win64|intel64|intel)(?:[-_.\s]|$)/i, 'x64'],
  [/(?:^|[-_.\s])(?:i[36]86|ia32|x86|386|32[-_]?bit|win32)(?:[-_.\s]|$)/i, 'x86'],
];

const VARIANT_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/(?:^|[-_.\s])unsigned(?:[-_.\s]|$)/i, 'unsigned'],
  [/(?:^|[-_.\s])debug(?:[-_.\s]|$)/i, 'debug'],
  [/(?:^|[-_.\s])remote[-_]?server(?:[-_.\s]|$)/i, 'remote-server'],
  [/(?:^|[-_.\s])cli(?:[-_.\s]|$)/i, 'cli'],
  [/[a-z]CLI(?:[-_.\s]|$)/, 'cli'],
  [/(?:^|[-_.\s])(?:foss|fdroid|f-droid|libre)(?:[-_.\s]|$)/i, 'foss'],
  [/(?:^|[-_.\s])(?:portable|no[-_]?installer)(?:[-_.\s]|$)|Portable(?=[._-]|$)/i, 'portable'],
  [/(?:^|[-_.\s])sciter(?:[-_.\s]|$)/i, 'sciter'],
  [/(?:^|[-_.\s])(?:headless|server)(?:[-_.\s]|$)/i, 'server'],
  [/(?:^|[-_.\s])legacy(?:[-_.\s]|$)/i, 'legacy'],
  [/(?:^|[-_.\s])(?:googleplay|playstore|gms)(?:[-_.\s]|$)/i, 'play'],
  [/(?:^|[-_.\s])qt6(?:[-_.\s\d]|$)/i, 'qt6'],
  [/(?:^|[-_.\s])qt5(?:[-_.\s\d]|$)/i, 'qt5'],
  [/[a-z]UserSetup(?:[-_.\s]|$)|(?:^|[-_.\s])user[-_]?setup(?:[-_.\s]|$)/i, 'user-setup'],
  [/(?:^|[-_.\s])musl(?:[-_.\s]|$)/i, 'musl'],
  [/(?:^|[-_.\s])signed(?:[-_.\s]|$)/i, 'signed'],
];

const PORTABLE_TOKEN =
  /(?:^|[-_.\s])(?:portable|no[-_]?installer)(?:[-_.\s]|$)|Portable(?=[._-]|$)/i;
const INSTALLER_TOKEN =
  /(?:^|[-_.\s])(?<!no[-_])(?:setup|installer|install)(?:[-_.\s]|$)/i;
const CAMEL_SETUP_TOKEN = /[a-z](?:User)?Setup(?:[-_.\s]|$)/;
const STANDALONE_ARM_TOKEN = /(?:^|[-_.\s])arm(?:[-_.\s]|$)/i;

const INSTALLER_FORMATS = new Set<PackageFormat>(['msi', 'msix', 'dmg', 'pkg']);
const PACKAGE_FORMATS = new Set<PackageFormat>(['apk', 'appimage', 'deb', 'rpm', 'flatpak']);
const ARCHIVE_FORMATS = new Set<PackageFormat>([
  'zip',
  'tar.gz',
  'tar.xz',
  'tar.bz2',
  'tar.zst',
  'txz',
  '7z',
]);

export interface AssetClassification {
  os: PlatformOs | null;
  explicitOs: boolean;
  arch: PlatformArch;
  explicitArch: boolean;
  format: PackageFormat;
  installMode: InstallMode;
  explicitInstaller: boolean;
  variant?: string;
}

export function detectFormat(filename: string): PackageFormat {
  for (const [pattern, format] of FORMAT_RULES) {
    if (pattern.test(filename)) {
      return format;
    }
  }
  return 'other';
}

export function detectOs(
  filename: string,
  format: PackageFormat,
): { os: PlatformOs | null; explicitOs: boolean } {
  const strictOs = STRICT_FORMAT_OS[format] ?? null;
  for (const [pattern, os] of EXPLICIT_OS_RULES) {
    if (pattern.test(filename)) {
      return { os: strictOs ?? os, explicitOs: true };
    }
  }
  const fallbackOs = strictOs ?? FALLBACK_FORMAT_OS[format] ?? null;
  return { os: fallbackOs, explicitOs: false };
}

export function detectArch(
  filename: string,
  os: PlatformOs | null = null,
): { arch: PlatformArch; explicitArch: boolean } {
  for (const [pattern, arch] of ARCH_RULES) {
    if (pattern.test(filename)) {
      return { arch, explicitArch: true };
    }
  }
  if (os === 'macos' && STANDALONE_ARM_TOKEN.test(filename)) {
    return { arch: 'arm64', explicitArch: true };
  }
  return { arch: 'unknown', explicitArch: false };
}

export function detectInstallMode(filename: string, format: PackageFormat): InstallMode {
  if (PORTABLE_TOKEN.test(filename)) {
    return 'portable';
  }
  if (INSTALLER_FORMATS.has(format) || format === 'exe') {
    return 'installer';
  }
  if (PACKAGE_FORMATS.has(format)) {
    return 'package';
  }
  if (ARCHIVE_FORMATS.has(format)) {
    return 'archive';
  }
  return 'unknown';
}

export function detectVariant(filename: string): string | undefined {
  for (const [pattern, variant] of VARIANT_RULES) {
    if (pattern.test(filename)) {
      return variant;
    }
  }
  return undefined;
}

export function classifyAsset(filename: string): AssetClassification {
  const format = detectFormat(filename);
  const { os, explicitOs } = detectOs(filename, format);
  const { arch, explicitArch } = detectArch(filename, os);
  const installMode = detectInstallMode(filename, format);
  const explicitInstaller =
    !PORTABLE_TOKEN.test(filename) &&
    (INSTALLER_TOKEN.test(filename) || CAMEL_SETUP_TOKEN.test(filename));
  const variant = detectVariant(filename);

  return {
    os,
    explicitOs,
    arch,
    explicitArch,
    format,
    installMode,
    explicitInstaller,
    ...(variant ? { variant } : {}),
  };
}
