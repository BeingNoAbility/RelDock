import type {
  AppEntity,
  AppRegistryEntry,
  CategoryEntry,
  CollectionEntry,
  CrossRegistryCheck,
  PlatformAssetGroup,
  RawReleaseAsset,
  ReleaseAssetMatch,
  RepoLockEntry,
} from '@reldock/schema';

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export type GitHubOwnerType = 'Organization' | 'User' | (string & {});

export interface GitHubRepoMetadata {
  id: number;
  ownerId: number;
  ownerType?: GitHubOwnerType;
  ownerAvatarUrl: string;
  fullName: string;
  description: string;
  topics: string[];
  homepage: string | null;
  licenseSpdxId: string | null;
  archived: boolean;
}

export interface GitHubReleaseData {
  id: number;
  tag: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  prerelease: boolean;
  body: string;
  immutable: boolean;
  assets: RawReleaseAsset[];
}

export interface CrossRegistryCandidate {
  url: string;
  sha256: string | null;
  variant?: string;
}

export interface CrossRegistryRecord {
  id: string;
  version: string;
  candidates: CrossRegistryCandidate[];
}

export interface CrossRegistryIndex {
  homebrewCasks: ReadonlyMap<string, CrossRegistryRecord>;
  scoopManifests: ReadonlyMap<string, CrossRegistryRecord>;
}

export interface DenylistCheckHit {
  id: string;
  repo: string;
  stage: 'registry' | 'github';
  reasons: string[];
}

export interface SentinelInput {
  entry: AppRegistryEntry;
  previousLock: RepoLockEntry | undefined;
  repoMeta: GitHubRepoMetadata;
  release: GitHubReleaseData;
  matchedAssets: readonly ReleaseAssetMatch[];
  assetGroups: readonly PlatformAssetGroup[];
  crossRegistryChecks: readonly CrossRegistryCheck[];
  syncedAt: string;
  maxSizeIncreaseRatio?: number;
  minBaselineBytes?: number;
}

export interface SentinelResult {
  frozen: boolean;
  reasons: string[];
  nextLockEntry: RepoLockEntry;
}

export type IconOrigin =
  | 'icon-url'
  | 'flathub'
  | 'fdroid'
  | 'org-avatar'
  | 'fallback-monogram';

export interface IconOriginCounts {
  'icon-url': number;
  flathub: number;
  fdroid: number;
  'org-avatar': number;
  'fallback-monogram': number;
}

export interface IconResult {
  iconPath: string;
  filePath: string;
  source: 'fetched' | 'fallback';
  origin: IconOrigin;
  bytes: number;
  warnings?: string[];
}

export interface SyncAppResult {
  entity: AppEntity;
  lockEntry: RepoLockEntry;
  icon: IconResult;
  unusedOverrides: string[];
  warnings: string[];
  rawAssetCount: number;
}

export interface SnapshotStats {
  total: number;
  frozen: number;
  tierA: number;
  tierB: number;
  tierC: number;
  crossRegistryVerified: number;
  crossRegistryPending: number;
  crossRegistryUnavailable: number;
  crossRegistryMismatch: number;
  iconsFetched: number;
  iconsFallback: number;
  iconOrigins?: IconOriginCounts;
  unusedOverrideCount: number;
}

export interface SnapshotFile {
  schemaVersion: 1;
  generatedAt: string;
  categories: CategoryEntry[];
  collections?: CollectionEntry[];
  apps: AppEntity[];
  stats: SnapshotStats;
}

export interface LastGoodSnapshotFile {
  schemaVersion: 1;
  updatedAt: string;
  apps: AppEntity[];
}

export interface EmitSummary {
  apiDir: string;
  iconsDir: string;
  snapshotPath: string;
  lastGoodSnapshotPath: string;
  locksPath: string;
  appFilesWritten: number;
  latestVersionsBytes: number;
  latestVersionsGzipBytes: number;
}

export interface SyncPipelineOptions {
  rootDir: string;
  siteBaseUrl?: string;
  githubToken?: string;
  concurrency?: number;
  maxFailedApps?: number;
  githubMaxRetries?: number;
  githubRetryDelayMs?: number;
  skipCrossRegistry?: boolean;
  skipIcons?: boolean;
  skipAttestations?: boolean;
  skipFlathubVerify?: boolean;
  fetchImpl?: FetchLike;
  now?: () => Date;
}

export interface SyncSummary {
  generatedAt: string;
  snapshot: SnapshotFile;
  emit: EmitSummary;
  warnings: string[];
  unusedOverridesByApp: Record<string, string[]>;
  rawAssetCounts: Record<string, number>;
}
