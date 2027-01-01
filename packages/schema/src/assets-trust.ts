import { z } from 'zod';
import {
  DigestStringSchema,
  InstallModeSchema,
  IsoDateTimeSchema,
  PackageFormatSchema,
  PlatformArchSchema,
  PlatformOsSchema,
  Sha256HexSchema,
  TrustTierSchema,
} from './primitives.js';

export const RawReleaseAssetSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1),
  browserDownloadUrl: z.string().url(),
  size: z.number().int().nonnegative(),
  contentType: z.string().optional(),
  digest: DigestStringSchema.nullable().optional(),
  updatedAt: IsoDateTimeSchema.optional(),
});
export type RawReleaseAsset = z.infer<typeof RawReleaseAssetSchema>;

export const ReleaseAssetMatchSchema = z.object({
  name: z.string().trim().min(1),
  downloadUrl: z.string().url(),
  size: z.number().int().nonnegative(),
  os: PlatformOsSchema,
  arch: PlatformArchSchema,
  format: PackageFormatSchema,
  installMode: InstallModeSchema,
  variant: z.string().trim().min(1).max(64).optional(),
  score: z.number().min(0).max(1),
  recommended: z.boolean(),
  matchedBy: z.enum(['override', 'heuristic']),
  sha256: Sha256HexSchema.nullable().optional(),
  digest: DigestStringSchema.nullable().optional(),
  reasons: z.array(z.string()).default([]),
});
export type ReleaseAssetMatch = z.infer<typeof ReleaseAssetMatchSchema>;

export const PlatformAssetGroupSchema = z.object({
  os: PlatformOsSchema,
  arch: PlatformArchSchema,
  recommended: ReleaseAssetMatchSchema.nullable(),
  alternatives: z.array(ReleaseAssetMatchSchema),
});
export type PlatformAssetGroup = z.infer<typeof PlatformAssetGroupSchema>;

export const CrossRegistrySourceSchema = z.enum([
  'homebrew-cask',
  'scoop',
  'winget',
  'flathub',
  'fdroid',
]);
export type CrossRegistrySource = z.infer<typeof CrossRegistrySourceSchema>;

export const CrossRegistryStatusSchema = z.enum([
  'verified',
  'pending',
  'unavailable',
  'mismatch',
]);
export type CrossRegistryStatus = z.infer<typeof CrossRegistryStatusSchema>;

export const CrossRegistryCheckSchema = z.object({
  source: CrossRegistrySourceSchema,
  status: CrossRegistryStatusSchema,
  upstreamVersion: z.string().trim().min(1).optional(),
  upstreamSha256: Sha256HexSchema.nullable().optional(),
  verifiedAssetNames: z.array(z.string().trim().min(1)).optional(),
  verifiedPlatforms: z.array(PlatformOsSchema).optional(),
  checkedAt: IsoDateTimeSchema.optional(),
});
export type CrossRegistryCheck = z.infer<typeof CrossRegistryCheckSchema>;

export const TrustLabelSchema = z.enum([
  'cross-registry-verified',
  'provenance-verified',
  'direct-from-source',
]);
export type TrustLabel = z.infer<typeof TrustLabelSchema>;

export const TrustSignalsSchema = z.object({
  tier: TrustTierSchema,
  label: TrustLabelSchema,
  repoPinned: z.boolean(),
  hasDigest: z.boolean(),
  immutableRelease: z.boolean(),
  hasAttestation: z.boolean(),
  flathubVerified: z.boolean().default(false),
  fdroidListed: z.boolean().default(false),
  crossRegistry: z.array(CrossRegistryCheckSchema).default([]),
  frozen: z.boolean().default(false),
  freezeReasons: z.array(z.string()).default([]),
});
export type TrustSignals = z.infer<typeof TrustSignalsSchema>;
