import type { PlatformOs } from '@reldock/schema';
import type { AssetClassification } from './classify.js';

export const RECOMMENDATION_THRESHOLD = 0.85;

export interface ScoringContext {
  classification: AssetClassification;
  inferredArch: boolean;
  soleArchiveForTarget: boolean;
}

export interface ScoreResult {
  score: number;
  reasons: string[];
}

const PENALTY_BY_VARIANT: Readonly<Record<string, readonly [number, string]>> = {
  unsigned: [-0.5, 'variant:unsigned(-0.50)'],
  debug: [-0.5, 'variant:debug(-0.50)'],
  'remote-server': [-0.45, 'variant:remote-server(-0.45)'],
  server: [-0.4, 'variant:server(-0.40)'],
  cli: [-0.3, 'variant:cli(-0.30)'],
  sciter: [-0.2, 'variant:sciter(-0.20)'],
  legacy: [-0.2, 'variant:legacy(-0.20)'],
  qt5: [-0.05, 'variant:qt5(-0.05)'],
  play: [-0.05, 'variant:play(-0.05)'],
};

const BONUS_BY_OS_VARIANT: Readonly<Record<string, readonly [number, string]>> = {
  'android:foss': [0.05, 'variant:foss(+0.05)'],
  'android:signed': [0.02, 'variant:signed(+0.02)'],
  'windows:user-setup': [0.02, 'variant:user-setup(+0.02)'],
  'linux:qt6': [0.02, 'variant:qt6(+0.02)'],
};

function applyVariantModifiers(
  variant: string | undefined,
  os: PlatformOs,
  reasons: string[],
): number {
  if (!variant) {
    return 0;
  }
  const penalty = PENALTY_BY_VARIANT[variant];
  if (penalty) {
    reasons.push(penalty[1]);
    return penalty[0];
  }
  const bonus = BONUS_BY_OS_VARIANT[`${os}:${variant}`];
  if (bonus) {
    reasons.push(bonus[1]);
    return bonus[0];
  }
  return 0;
}

function scoreAndroid(ctx: ScoringContext, reasons: string[]): number {
  const { classification, inferredArch } = ctx;
  let score = 0;
  if (classification.format === 'apk') {
    score += 0.5;
    reasons.push('format:apk(+0.50)');
  }
  if (classification.explicitArch || inferredArch) {
    score += 0.35;
    reasons.push(
      inferredArch ? 'arch:inferred-universal(+0.35)' : `arch:${classification.arch}(+0.35)`,
    );
  }
  if (classification.arch === 'universal' && classification.explicitArch) {
    score += 0.02;
    reasons.push('arch:universal-bonus(+0.02)');
  }
  return score;
}

const MACOS_ARCHIVE_FORMATS = new Set(['zip', 'tar.gz']);

function scoreMacos(ctx: ScoringContext, reasons: string[]): number {
  const { classification, inferredArch, soleArchiveForTarget } = ctx;
  const isMacArchive = MACOS_ARCHIVE_FORMATS.has(classification.format);
  let score = 0;
  if (classification.format === 'dmg' || classification.format === 'pkg') {
    score += 0.55;
    reasons.push(`format:${classification.format}(+0.55)`);
    if (classification.format === 'dmg') {
      score += 0.02;
      reasons.push('format:dmg-pref(+0.02)');
    }
  } else if (isMacArchive && classification.explicitOs) {
    score += 0.4;
    reasons.push(`format:macos-${classification.format}(+0.40)`);
  }
  if (classification.explicitArch) {
    score += 0.35;
    reasons.push(`arch:${classification.arch}(+0.35)`);
  } else if (inferredArch) {
    score += 0.3;
    reasons.push(`arch:inferred-${classification.arch}(+0.30)`);
  }
  if (soleArchiveForTarget && isMacArchive) {
    score += 0.15;
    reasons.push('sole-archive-boost(+0.15)');
  }
  return score;
}

function scoreWindowsMode(c: AssetClassification, reasons: string[]): number {
  if (c.format === 'msi' || c.format === 'msix' || (c.format === 'exe' && c.explicitInstaller)) {
    reasons.push('mode:installer(+0.15)');
    return 0.15;
  }
  if (c.format === 'exe' && c.installMode !== 'portable') {
    reasons.push('mode:exe-default(+0.10)');
    return 0.1;
  }
  if (c.installMode === 'portable' || c.installMode === 'archive') {
    reasons.push(`mode:${c.installMode}(+0.05)`);
    return 0.05;
  }
  return 0;
}

function scoreWindows(ctx: ScoringContext, reasons: string[]): number {
  const { classification, inferredArch, soleArchiveForTarget } = ctx;
  let score = 0;
  const isNative = ['msi', 'msix', 'exe'].includes(classification.format);
  const isArchive = classification.format === 'zip' || classification.format === '7z';
  if (isNative) {
    score += 0.5;
    reasons.push(`format:${classification.format}(+0.50)`);
  } else if (isArchive && classification.explicitOs) {
    score += 0.35;
    reasons.push(`format:win-${classification.format}(+0.35)`);
  }
  if (classification.explicitArch) {
    score += 0.3;
    reasons.push(`arch:${classification.arch}(+0.30)`);
  } else if (inferredArch) {
    score += 0.25;
    reasons.push(`arch:inferred-${classification.arch}(+0.25)`);
  }
  score += scoreWindowsMode(classification, reasons);
  if (soleArchiveForTarget && isArchive) {
    score += 0.15;
    reasons.push('sole-archive-boost(+0.15)');
  }
  return score;
}

const LINUX_TARBALL_FORMATS = new Set(['tar.gz', 'tar.xz', 'tar.bz2', 'tar.zst', 'txz']);
const LINUX_IMPLIED_TARBALLS = new Set(['tar.zst', 'txz']);

function scoreLinux(ctx: ScoringContext, reasons: string[]): number {
  const { classification, inferredArch, soleArchiveForTarget } = ctx;
  let score = 0;
  const isTarball = LINUX_TARBALL_FORMATS.has(classification.format);
  if (classification.format === 'appimage') {
    score += 0.55;
    reasons.push('format:appimage(+0.55)');
  } else if (['deb', 'rpm', 'flatpak'].includes(classification.format)) {
    score += 0.5;
    reasons.push(`format:${classification.format}(+0.50)`);
  } else if (isTarball && (classification.explicitOs || LINUX_IMPLIED_TARBALLS.has(classification.format))) {
    score += 0.35;
    reasons.push(`format:linux-${classification.format}(+0.35)`);
  }
  if (classification.explicitArch) {
    score += 0.35;
    reasons.push(`arch:${classification.arch}(+0.35)`);
  } else if (inferredArch) {
    score += 0.3;
    reasons.push(`arch:inferred-${classification.arch}(+0.30)`);
  }
  if (soleArchiveForTarget && isTarball) {
    score += 0.15;
    reasons.push('sole-archive-boost(+0.15)');
  }
  return score;
}

const OS_SCORERS: Readonly<Record<PlatformOs, (ctx: ScoringContext, reasons: string[]) => number>> =
  {
    android: scoreAndroid,
    macos: scoreMacos,
    windows: scoreWindows,
    linux: scoreLinux,
  };

export function scoreClassifiedAsset(ctx: ScoringContext): ScoreResult {
  const os = ctx.classification.os;
  if (!os) {
    return { score: 0, reasons: ['os:unknown'] };
  }
  const reasons: string[] = [];
  const raw =
    OS_SCORERS[os](ctx, reasons) +
    applyVariantModifiers(ctx.classification.variant, os, reasons);
  const clamped = Math.max(0, Math.min(1, raw));
  return {
    score: Math.round(clamped * 1000) / 1000,
    reasons,
  };
}
