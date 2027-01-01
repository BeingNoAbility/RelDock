import { z } from 'zod';
import {
  AppIdSchema,
  DigestStringSchema,
  IsoDateTimeSchema,
  RepoSlugSchema,
} from './primitives.js';

export const RepoLockEntrySchema = z
  .object({
    repository_id: z.number().int().positive(),
    owner_id: z.number().int().positive(),
    repo: RepoSlugSchema,
    last_tag: z.string().trim().min(1),
    last_published_at: IsoDateTimeSchema,
    asset_digests: z.record(z.string().min(1), DigestStringSchema).default({}),
    asset_sizes: z.record(z.string().min(1), z.number().int().nonnegative()).default({}),
    frozen: z.boolean().default(false),
    freeze_reasons: z.array(z.string()).default([]),
    consecutive_failures: z.number().int().nonnegative().optional(),
    locked_at: IsoDateTimeSchema,
  })
  .strict();
export type RepoLockEntry = z.infer<typeof RepoLockEntrySchema>;

export const RepoLockStateSchema = z
  .object({
    schema_version: z.literal(1),
    updated_at: IsoDateTimeSchema,
    repos: z.record(AppIdSchema, RepoLockEntrySchema),
  })
  .strict();
export type RepoLockState = z.infer<typeof RepoLockStateSchema>;

/**
 * UniGetUI .ubundle export_version 2 security-hardened schema (DESIGN.md §2.3).
 * Hard-locks SkipHashCheck to false and CustomParameters to [] to prevent
 * command/parameter injection and hash verification bypass.
 */
export const UbundleInstallOptionsV2Schema = z
  .object({
    SkipHashCheck: z.literal(false),
    CustomParameters: z.tuple([]),
    InteractiveInstallation: z.boolean().default(false),
    RunAsAdministrator: z.literal(false).default(false),
    Architecture: z.enum(['', 'x64', 'x86', 'arm64']).default(''),
    InstallationScope: z.enum(['', 'user', 'machine']).default(''),
    PreRelease: z.boolean().default(false),
    CustomInstallLocation: z.literal('').default(''),
    Version: z.string().max(64).default(''),
    SkipMinorUpdates: z.boolean().default(false),
    OverridesNextLevelOpts: z.boolean().default(false),
    KillBeforeOperation: z.boolean().default(false),
  })
  .strict();
export type UbundleInstallOptionsV2 = z.infer<typeof UbundleInstallOptionsV2Schema>;

export const UbundleUpdatesOptionsV2Schema = z
  .object({
    UpdatesIgnored: z.boolean().default(false),
    IgnoredVersion: z.string().max(64).default(''),
  })
  .strict();

export const UbundleManagerNameSchema = z.enum([
  'Winget',
  'Scoop',
  'Homebrew',
  'Flatpak',
]);

export const UbundlePackageV2Schema = z
  .object({
    Id: z.string().trim().min(1).max(160),
    Name: z.string().trim().min(1).max(120),
    Version: z.string().trim().max(64).default(''),
    Source: z.string().trim().min(1).max(64),
    ManagerName: UbundleManagerNameSchema,
    InstallationOptions: UbundleInstallOptionsV2Schema,
    Updates: UbundleUpdatesOptionsV2Schema.default({
      UpdatesIgnored: false,
      IgnoredVersion: '',
    }),
  })
  .strict();
export type UbundlePackageV2 = z.infer<typeof UbundlePackageV2Schema>;

export const UbundleV2Schema = z
  .object({
    export_version: z.literal(2),
    packages: z.array(UbundlePackageV2Schema).max(200),
    incompatible_packages_info: z.string().max(500).default(''),
    incompatible_packages: z.array(z.record(z.string(), z.unknown())).default([]),
  })
  .strict();
export type UbundleV2 = z.infer<typeof UbundleV2Schema>;

/**
 * URL Hash share payload contract (DESIGN.md §2.3):
 * Strictly limited to immutable catalog IDs and a short plain-text title.
 * External URLs, HTML tags, or custom commands are forbidden.
 */
export const ShareStackPayloadSchema = z
  .object({
    v: z.literal(1),
    title: z
      .string()
      .trim()
      .max(48)
      .regex(/^[^<>`"']*$/, 'Title must be plain text without HTML/quote characters')
      .optional(),
    ids: z.array(AppIdSchema).min(1).max(64),
  })
  .strict();
export type ShareStackPayload = z.infer<typeof ShareStackPayloadSchema>;

export const ObtainiumAppEntrySchema = z.object({
  id: z.string().trim().min(1),
  url: z.string().url(),
  author: z.string().trim().min(1),
  name: z.string().trim().min(1),
  additionalSettings: z.string().default('{}'),
});
export type ObtainiumAppEntry = z.infer<typeof ObtainiumAppEntrySchema>;

export const ObtainiumExportSchema = z.object({
  apps: z.array(ObtainiumAppEntrySchema),
});
export type ObtainiumExport = z.infer<typeof ObtainiumExportSchema>;
