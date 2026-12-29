import { z } from 'zod';
import {
  AppIdSchema,
  LocalizedTextSchema,
  RegexStringSchema,
  RepoSlugSchema,
} from './primitives.js';

export const EcosystemLinksSchema = z
  .object({
    homebrewCask: z.string().trim().min(1).max(120).optional(),
    winget: z.string().trim().min(1).max(120).optional(),
    scoop: z.string().trim().min(1).max(120).optional(),
    flathub: z.string().trim().min(1).max(160).optional(),
    fdroid: z.string().trim().min(1).max(160).optional(),
    izzyOnDroid: z.string().trim().min(1).max(160).optional(),
  })
  .strict();
export type EcosystemLinks = z.infer<typeof EcosystemLinksSchema>;

export const PlatformNoteValueSchema = z.union([
  z.string().trim().min(1).max(500),
  LocalizedTextSchema,
]);
export type PlatformNoteValue = z.infer<typeof PlatformNoteValueSchema>;

export const PlatformNotesSchema = z
  .object({
    android: PlatformNoteValueSchema.optional(),
    macos: PlatformNoteValueSchema.optional(),
    windows: PlatformNoteValueSchema.optional(),
    linux: PlatformNoteValueSchema.optional(),
  })
  .strict();
export type PlatformNotes = z.infer<typeof PlatformNotesSchema>;

export const AssetOverridesSchema = z
  .object({
    android: RegexStringSchema.optional(),
    macos: RegexStringSchema.optional(),
    windows: RegexStringSchema.optional(),
    linux: RegexStringSchema.optional(),
    'android-arm64': RegexStringSchema.optional(),
    'android-armv7': RegexStringSchema.optional(),
    'android-x64': RegexStringSchema.optional(),
    'android-universal': RegexStringSchema.optional(),
    'macos-arm64': RegexStringSchema.optional(),
    'macos-x64': RegexStringSchema.optional(),
    'macos-universal': RegexStringSchema.optional(),
    'windows-x64': RegexStringSchema.optional(),
    'windows-arm64': RegexStringSchema.optional(),
    'windows-x86': RegexStringSchema.optional(),
    'linux-x64': RegexStringSchema.optional(),
    'linux-arm64': RegexStringSchema.optional(),
    'linux-armv7': RegexStringSchema.optional(),
  })
  .strict();
export type AssetOverrides = z.infer<typeof AssetOverridesSchema>;

export const ALLOWED_ICON_HOSTS: ReadonlySet<string> = new Set([
  'avatars.githubusercontent.com',
  'raw.githubusercontent.com',
  'github.com',
  'objects.githubusercontent.com',
  'dl.flathub.org',
  'flathub.org',
  'f-droid.org',
]);

export function isAllowedIconUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      ALLOWED_ICON_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

export const IconUrlSchema = z
  .string()
  .trim()
  .url()
  .refine(
    isAllowedIconUrl,
    'iconUrl must use HTTPS on an allowlisted host (GitHub, Flathub, or F-Droid)',
  );

export const AlternativeNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine(
    (v) => !/[<>"'`]/.test(v),
    'alternativesTo entries must be plain text without angle brackets or quotes',
  );
export type AlternativeName = z.infer<typeof AlternativeNameSchema>;

export const AppRegistryEntrySchema = z
  .object({
    id: AppIdSchema,
    repo: RepoSlugSchema,
    name: z.string().trim().min(1).max(100),
    categories: z.array(AppIdSchema).min(1).max(6),
    i18n: LocalizedTextSchema,
    alternativesTo: z.array(AlternativeNameSchema).max(5).optional(),
    homepage: z.string().url().optional(),
    iconUrl: IconUrlSchema.optional(),
    license: z.string().trim().min(1).max(64).optional(),
    licenseOverride: z.string().trim().min(1).max(64).optional(),
    ecosystems: EcosystemLinksSchema.optional(),
    notes: PlatformNotesSchema.optional(),
    assetOverrides: AssetOverridesSchema.optional(),
  })
  .strict();
export type AppRegistryEntry = z.infer<typeof AppRegistryEntrySchema>;

function assertUniqueStrings(
  items: string[],
  ctx: z.RefinementCtx,
  field: string,
): void {
  const seen = new Set<string>();
  items.forEach((value, index) => {
    if (seen.has(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [index, field],
        message: `Duplicate ${field}: "${value}"`,
      });
    }
    seen.add(value);
  });
}

export const AppRegistryListSchema = z
  .array(AppRegistryEntrySchema)
  .min(1)
  .superRefine((entries, ctx) => {
    assertUniqueStrings(
      entries.map((item) => item.id),
      ctx,
      'id',
    );
    assertUniqueStrings(
      entries.map((item) => item.repo.toLowerCase()),
      ctx,
      'repo',
    );
  });
export type AppRegistryList = z.infer<typeof AppRegistryListSchema>;

export const CategoryEntrySchema = z
  .object({
    id: AppIdSchema,
    en: z.string().trim().min(1).max(60),
    zh: z.string().trim().min(1).max(60),
    description: LocalizedTextSchema.optional(),
    order: z.number().int().nonnegative().optional(),
  })
  .strict();
export type CategoryEntry = z.infer<typeof CategoryEntrySchema>;

export const CategoriesSchema = z
  .array(CategoryEntrySchema)
  .min(1)
  .superRefine((items, ctx) => {
    assertUniqueStrings(
      items.map((item) => item.id),
      ctx,
      'id',
    );
  });
export type Categories = z.infer<typeof CategoriesSchema>;

export const CollectionEntrySchema = z
  .object({
    id: AppIdSchema,
    name: LocalizedTextSchema,
    description: LocalizedTextSchema,
    apps: z.array(AppIdSchema).min(1).max(20),
  })
  .strict();
export type CollectionEntry = z.infer<typeof CollectionEntrySchema>;

export const CollectionsSchema = z.array(CollectionEntrySchema).superRefine((items, ctx) => {
  assertUniqueStrings(
    items.map((item) => item.id),
    ctx,
    'id',
  );
});
export type Collections = z.infer<typeof CollectionsSchema>;

export const DenylistSchema = z
  .object({
    blockedKeywords: z.array(z.string().trim().min(1)),
    blockedTopics: z.array(z.string().trim().min(1)),
    blockedRepos: z.array(z.string().trim().min(1)),
    blockedPatterns: z.array(RegexStringSchema).optional(),
    allowedRepos: z.array(RepoSlugSchema).optional(),
  })
  .strict();
export type Denylist = z.infer<typeof DenylistSchema>;
