export { getDropReason, isNoiseAsset } from './noise.js';
export {
  classifyAsset,
  detectArch,
  detectFormat,
  detectInstallMode,
  detectOs,
  detectVariant,
  type AssetClassification,
} from './classify.js';
export {
  RECOMMENDATION_THRESHOLD,
  scoreClassifiedAsset,
  type ScoreResult,
  type ScoringContext,
} from './scoring.js';
export { compileOverrides, findOverrideHit, type OverrideHit } from './overrides.js';
export {
  matchReleaseAssets,
  type DroppedAsset,
  type MatchReleaseOptions,
  type MatchReleaseResult,
} from './matcher.js';
