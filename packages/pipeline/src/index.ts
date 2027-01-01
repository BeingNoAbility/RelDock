export * from './types.js';
export {
  DenylistBlockedError,
  assertRegistryDenylistClean,
  checkGitHubRepoDenylist,
  checkRegistryEntryDenylist,
  matchesKeywordSafe,
} from './denylist-gate.js';
export { isOsiApprovedSpdx, resolveLicenseInfo } from './license.js';
export {
  compareVersions,
  normalizeVersionString,
  parseVersion,
  versionsMatch,
  type ParsedVersion,
} from './version.js';
export {
  GitHubRateLimitError,
  checkArtifactAttestation,
  fetchGitHubRepo,
  fetchLatestRelease,
  sanitizeReleaseSummary,
  type GitHubClientOptions,
} from './github-client.js';
export {
  areLockMapsSubstantivelyEqual,
  buildAssetDigestMap,
  buildAssetSizeMap,
  isLockEntrySubstantivelyEqual,
} from './lock-state.js';
export {
  DEFAULT_MAX_SIZE_INCREASE_RATIO,
  DEFAULT_MIN_BASELINE_BYTES,
  detectEncryptedArchiveHint,
  evaluateSentinel,
} from './sentinel.js';
export {
  fetchFlathubVerification,
  fetchHomebrewCaskIndex,
  fetchScoopIndex,
  parseHomebrewCasks,
  parseScoopManifest,
} from './cross-registry-fetch.js';
export {
  deriveVerifiedPlatforms,
  normalizeExternalSha256,
  normalizeGitHubDownloadUrl,
  verifyAgainstRecord,
  verifyCrossRegistry,
} from './cross-registry-verify.js';
export { computeTrustSignals, type TrustInputs } from './trust.js';
export {
  ALLOWED_ICON_HOSTS,
  ICON_FETCH_TIMEOUT_MS,
  ICON_SIZE_PX,
  MAX_ICON_BYTES,
  SQUIRCLE_PALETTE,
  buildFallbackSquircleSvg,
  extractInitials,
  fetchAndNormalizeIcon,
  inspectWebpIcon,
  isAllowedIconBuffer,
  isAllowedIconUrl,
  isAllowedRasterBuffer,
  isSafeUtf8SvgBuffer,
  looksLikeUnsafeSvg,
  normalizeBufferToWebp,
  renderFallbackIconWebp,
  syncAppIcon,
  type IconFetchResult,
  type IconSyncOptions,
} from './icon-normalizer.js';
export {
  FDROID_REPO_BASE,
  FLATHUB_APPSTREAM_BASE,
  buildFdroidIconUrl,
  fetchFlathubIconUrl,
  syncResolvedAppIcon,
  type IconResolveInput,
  type IconResolveOptions,
} from './icon-sources.js';
export {
  DEFAULT_RELDOCK_BASE,
  DEFAULT_RELDOCK_SITE,
  escapeXml,
  renderAllAtomFeed,
  renderAppAtomFeed,
  renderBadgeSvg,
  resolveSiteBaseUrl,
} from './emit-xml-svg.js';
export {
  buildFailClosedFrozenEntity,
  buildFreshEntity,
  buildFrozenEntity,
  buildStaleFallbackEntity,
  derivePlatforms,
  findPrimaryDigest,
} from './entity-builder.js';
export {
  buildCatalogMin,
  buildLatestVersions,
  emitAllArtifacts,
  writeLastGoodSnapshotIfChanged,
  writeRepoLocksIfChanged,
  type EmitArtifactsInput,
} from './emit-artifacts.js';
export {
  loadOptionalCollections,
  loadPreviousSnapshotApps,
  loadRegistry,
  loadRepoLocks,
  type LoadedRegistry,
} from './registry-loader.js';
export {
  STALE_FAILURE_ESCALATION_THRESHOLD,
  buildStaleFallbackResult,
  ensureFallbackIconOnDisk,
  isFatalSyncError,
  resolveCircuitBreakerLimit,
} from './sync-resilience.js';
export { syncSingleApp, type SyncSingleAppContext } from './sync-app.js';
export { runSyncPipeline } from './sync-runner.js';
