const NOISE_SUFFIXES = [
  '.sha256',
  '.sha512',
  '.sha1',
  '.md5',
  '.sha256sum',
  '.sha512sum',
  '.b2sum',
  '.digest',
  '.sig',
  '.asc',
  '.minisig',
  '.gpg',
  '.sbom',
  '.spdx',
  '.spdx.json',
  '.cdx.json',
  '.intoto.jsonl',
  '.pem',
  '.crt',
  '.cer',
  '.pub',
  '.attestation',
  '.blockmap',
  '.zsync',
  '.nupkg',
  '.pdb',
  '.dsym',
  '.dsym.zip',
  '.dwarf',
  '.map',
  '.txt',
  '.md',
  '.json',
  '.yml',
  '.yaml',
  '.xml',
  '.html',
  '.pdf',
  '.diff',
  '.patch',
  '.torrent',
  '.aab',
  '.symbols',
  '.debug',
] as const;

const NOISE_PATTERNS: ReadonlyArray<RegExp> = [
  /^source\s*code/i,
  /^(?:sha(?:1|256|512)|md5|b2)?sums?(?:\.[^.]+)?$/i,
  /^checksums?(?:\.[^.]+)?$/i,
  /^latest(?:-[a-z0-9_.-]+)?\.ya?ml$/i,
  /^releases$/i,
  /^(?:changelog|readme|license|notice)(?:\.[^.]+)?$/i,
  /[._-](?:src|source|sources)(?:[._-]v?\d|\.(?:tar|tgz|txz|tbz|zip|7z))/i,
  /(?:^|[._-])(?:src|source|sources)\.(?:tar\.(?:gz|xz|bz2|zst)|tgz|txz|zip|7z)$/i,
  /\.dsym(?:\.|$)/i,
  /dont[-_.\s]?use[-_.\s]?this/i,
  /[-_.]pdbs?\.(?:zip|7z|tar\.[a-z0-9]+)$/i,
  /[-_.](?:debug|symbols?)[-_.].*\.(?:zip|tar\.gz|tar\.xz|7z)$/i,
];

const UNSUPPORTED_OS_PATTERN =
  /(?:^|[-_.\s])(freebsd|openbsd|netbsd|dragonfly|solaris|illumos|aix|plan9|ios|tvos|watchos|wasm|wasi)(?:[-_.\s]|$)/i;

const NON_ANDROID_APK_PATTERN = /(?:^|[-_.\s])(?:alpine|openwrt)\d*(?:[-_.\s]|$)/i;

export function getDropReason(filename: string): string | null {
  const lower = filename.trim().toLowerCase();
  if (lower.length === 0) {
    return 'empty-name';
  }
  for (const suffix of NOISE_SUFFIXES) {
    if (lower.endsWith(suffix)) {
      return `noise-suffix:${suffix}`;
    }
  }
  for (const pattern of NOISE_PATTERNS) {
    if (pattern.test(filename)) {
      return 'noise-pattern';
    }
  }
  if (UNSUPPORTED_OS_PATTERN.test(filename)) {
    return 'unsupported-os';
  }
  if (lower.endsWith('.apk') && NON_ANDROID_APK_PATTERN.test(filename)) {
    return 'non-android-apk';
  }
  return null;
}

export function isNoiseAsset(filename: string): boolean {
  return getDropReason(filename) !== null;
}
