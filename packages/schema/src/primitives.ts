import { z } from 'zod';

export const PlatformOsSchema = z.enum(['android', 'macos', 'windows', 'linux']);
export type PlatformOs = z.infer<typeof PlatformOsSchema>;

export const PlatformArchSchema = z.enum([
  'arm64',
  'x64',
  'x86',
  'armv7',
  'universal',
  'unknown',
]);
export type PlatformArch = z.infer<typeof PlatformArchSchema>;

export const PackageFormatSchema = z.enum([
  'apk',
  'dmg',
  'pkg',
  'msi',
  'msix',
  'exe',
  'appimage',
  'deb',
  'rpm',
  'flatpak',
  'zip',
  'tar.gz',
  'tar.xz',
  'tar.bz2',
  'tar.zst',
  'txz',
  '7z',
  'other',
]);
export type PackageFormat = z.infer<typeof PackageFormatSchema>;

export const InstallModeSchema = z.enum([
  'installer',
  'portable',
  'archive',
  'package',
  'unknown',
]);
export type InstallMode = z.infer<typeof InstallModeSchema>;

export const TrustTierSchema = z.enum(['A', 'B', 'C']);
export type TrustTier = z.infer<typeof TrustTierSchema>;

export const AppIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'Must be a lowercase alphanumeric slug (a-z, 0-9, -)');
export type AppId = z.infer<typeof AppIdSchema>;

export const RepoSlugSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'Must be in "owner/repo" format');
export type RepoSlug = z.infer<typeof RepoSlugSchema>;

export const Sha256HexSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{64}$/, 'Must be a 64-character SHA-256 hex string');
export type Sha256Hex = z.infer<typeof Sha256HexSchema>;

export const DigestStringSchema = z
  .string()
  .trim()
  .regex(/^sha256:[a-fA-F0-9]{64}$/, 'Must be in "sha256:<64-hex>" format');
export type DigestString = z.infer<typeof DigestStringSchema>;

export const IsoDateTimeSchema = z.string().datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

export const LocalizedTextSchema = z.object({
  en: z.string().trim().min(1).max(240),
  zh: z.string().trim().min(1).max(240),
});
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export function isValidRegexPattern(pattern: string): boolean {
  try {
    new RegExp(pattern, 'i');
    return true;
  } catch {
    return false;
  }
}

export const RegexStringSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(isValidRegexPattern, 'Must be a valid regular expression');

export function extractSha256FromDigest(digest: string | null | undefined): string | null {
  if (!digest) {
    return null;
  }
  const match = /^sha256:([a-fA-F0-9]{64})$/.exec(digest.trim());
  return match?.[1]?.toLowerCase() ?? null;
}
