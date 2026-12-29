import { z } from 'zod';
import {
  AppIdSchema,
  IsoDateTimeSchema,
  LocalizedTextSchema,
  PlatformOsSchema,
  RepoSlugSchema,
  TrustTierSchema,
} from './primitives.js';
import {
  AlternativeNameSchema,
  CategoryEntrySchema,
  CollectionEntrySchema,
  EcosystemLinksSchema,
  PlatformNotesSchema,
} from './registry.js';
import {
  PlatformAssetGroupSchema,
  ReleaseAssetMatchSchema,
  TrustSignalsSchema,
} from './assets-trust.js';

export const ReleaseInfoSchema = z.object({
  tag: z.string().trim().min(1),
  name: z.string().trim().optional(),
  publishedAt: IsoDateTimeSchema,
  htmlUrl: z.string().url(),
  prerelease: z.boolean().default(false),
  summary: z.string().max(6000).optional(),
});
export type ReleaseInfo = z.infer<typeof ReleaseInfoSchema>;

export const LicenseInfoSchema = z.object({
  spdxId: z.string().trim().min(1).max(64),
  osiApproved: z.boolean(),
});
export type LicenseInfo = z.infer<typeof LicenseInfoSchema>;

export const AppEntitySchema = z.object({
  schemaVersion: z.literal(1),
  id: AppIdSchema,
  repo: RepoSlugSchema,
  repoDatabaseId: z.number().int().positive(),
  ownerId: z.number().int().positive(),
  name: z.string().trim().min(1).max(100),
  categories: z.array(AppIdSchema).min(1),
  i18n: LocalizedTextSchema,
  alternativesTo: z.array(AlternativeNameSchema).max(5).optional(),
  homepage: z.string().url().optional(),
  license: LicenseInfoSchema,
  iconPath: z.string().trim().min(1).optional(),
  platforms: z.array(PlatformOsSchema),
  ecosystems: EcosystemLinksSchema.default({}),
  notes: PlatformNotesSchema.default({}),
  release: ReleaseInfoSchema,
  assets: z.array(ReleaseAssetMatchSchema),
  assetGroups: z.array(PlatformAssetGroupSchema),
  trust: TrustSignalsSchema,
  syncedAt: IsoDateTimeSchema,
});
export type AppEntity = z.infer<typeof AppEntitySchema>;

export const CatalogMinEntrySchema = z.object({
  id: AppIdSchema,
  name: z.string().trim().min(1).max(100),
  repo: RepoSlugSchema,
  categories: z.array(AppIdSchema).min(1),
  i18n: LocalizedTextSchema,
  alternativesTo: z.array(AlternativeNameSchema).max(5).optional(),
  platforms: z.array(PlatformOsSchema),
  iconPath: z.string().trim().min(1).optional(),
  latestTag: z.string().trim().min(1),
  publishedAt: IsoDateTimeSchema,
  trustTier: TrustTierSchema,
  frozen: z.boolean().default(false),
  ecosystems: EcosystemLinksSchema.optional(),
});
export type CatalogMinEntry = z.infer<typeof CatalogMinEntrySchema>;

export const CatalogMinSchema = z.object({
  schemaVersion: z.literal(1),
  generatedAt: IsoDateTimeSchema,
  categories: z.array(CategoryEntrySchema),
  collections: z.array(CollectionEntrySchema).optional(),
  apps: z.array(CatalogMinEntrySchema),
});
export type CatalogMin = z.infer<typeof CatalogMinSchema>;

export const LatestVersionEntrySchema = z.object({
  tag: z.string().trim().min(1),
  publishedAt: IsoDateTimeSchema,
  url: z.string().url(),
  frozen: z.boolean().optional(),
});
export type LatestVersionEntry = z.infer<typeof LatestVersionEntrySchema>;

export const LatestVersionsSchema = z.record(AppIdSchema, LatestVersionEntrySchema);
export type LatestVersions = z.infer<typeof LatestVersionsSchema>;
