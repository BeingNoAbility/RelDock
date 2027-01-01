import type { CrossRegistryCheck, CrossRegistrySource } from '@reldock/schema';
import { resolveCheckPlatforms, type AssetTrustScope } from '../lib/trust-scope';
import { getMessages, type Locale } from './index';

const SOURCE_LABELS: Record<CrossRegistrySource, string> = {
  'homebrew-cask': 'Homebrew Cask',
  scoop: 'Scoop',
  winget: 'WinGet',
  flathub: 'Flathub',
  fdroid: 'F-Droid',
};

export function formatAssetTrustScopeNote(
  scope: AssetTrustScope,
  locale: Locale,
): string | null {
  if (scope.kind === 'none') {
    return null;
  }
  if (scope.kind === 'asset-verified') {
    const sources = scope.sources.map((s) => SOURCE_LABELS[s]).join(' / ');
    return locale === 'zh'
      ? `本安装包已跨源核对一致（${sources}）`
      : `This file verified via ${sources}`;
  }
  const t = getMessages(locale);
  const platforms = scope.platforms.map((os) => t.osNames[os]).join(' / ');
  return locale === 'zh'
    ? `同发布 ${platforms} 包已跨源核对；当前文件为官方直发`
    : `${platforms} package verified in this release; this file is direct from source`;
}

export function formatCrossRegistrySummary(
  checks: readonly CrossRegistryCheck[],
  locale: Locale,
): string {
  const t = getMessages(locale);
  if (checks.length === 0) {
    return t.trust.crossUnavailable;
  }
  const statusLabels: Record<CrossRegistryCheck['status'], string> = {
    verified: t.trust.crossVerified,
    pending: t.trust.crossPending,
    unavailable: t.trust.crossUnavailable,
    mismatch: t.trust.crossMismatch,
  };
  return checks
    .map((check) => {
      const details: string[] = [];
      if (check.status === 'verified') {
        const platforms = resolveCheckPlatforms(check)
          .map((os) => t.osNames[os])
          .join(' / ');
        if (platforms) {
          details.push(platforms);
        }
      }
      if (check.upstreamVersion) {
        details.push(check.upstreamVersion);
      }
      const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';
      return `${check.source}: ${statusLabels[check.status]}${suffix}`;
    })
    .join(' · ');
}
