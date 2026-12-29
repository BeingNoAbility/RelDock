import type { AppEntity, CrossRegistryCheck, PlatformOs, ReleaseAssetMatch } from '@reldock/schema';
import { getMessages, localizeNote, truncateSha256, type Locale, type Messages } from '../i18n';

export interface DetailTableRow {
  label: string;
  value?: string;
  mono?: boolean;
  copyValue?: string;
  copyLabel?: string;
  copiedLabel?: string;
  href?: string;
  linkText?: string;
  note?: string;
}
import {
  buildAndroidTracking,
  buildNativeCommands,
  getVirusTotalUrl,
  type AndroidTrackingInfo,
  type PackageManagerCommand,
} from './commands';
import { withBase, withSite } from './paths';
import {
  buildTargetActionPlan,
  DEVICE_TARGETS,
  resolveAssetForTarget,
  targetToOs,
  type AppTargetActionPlan,
} from './targets';

export interface MirrorAssetOption {
  url: string;
  fileName: string;
  sha256: string | null;
  os: PlatformOs;
}

export interface OsInstallNote {
  os: PlatformOs;
  text: string;
}

export interface TargetChecksumRow {
  targetsAttr: string;
  sha256: string | null;
  truncated: string;
  virusTotalUrl: string | null;
}

export interface PackageGroupView {
  heading: string;
  assets: ReleaseAssetMatch[];
}

export interface DetailPageModel {
  statusTone: 'green' | 'gray' | 'red';
  statusLabel: string;
  statusProLabel: string;
  plan: AppTargetActionPlan;
  notes: OsInstallNote[];
  commands: PackageManagerCommand[];
  androidInfo: AndroidTrackingInfo | null;
  checksumRows: TargetChecksumRow[];
  techRows: DetailTableRow[];
  packageGroups: PackageGroupView[];
  mirrorPayload: Record<string, MirrorAssetOption>;
  badgeUrl: string;
}

function formatCrossRegistry(checks: readonly CrossRegistryCheck[], t: Messages): string {
  if (checks.length === 0) {
    return t.trust.crossUnavailable;
  }
  const map: Record<CrossRegistryCheck['status'], string> = {
    verified: t.trust.crossVerified,
    pending: t.trust.crossPending,
    unavailable: t.trust.crossUnavailable,
    mismatch: t.trust.crossMismatch,
  };
  return checks
    .map((c) => `${c.source}: ${map[c.status]}${c.upstreamVersion ? ` (${c.upstreamVersion})` : ''}`)
    .join(' · ');
}

function formatProvenance(app: AppEntity, t: Messages): string {
  const parts = [
    `Immutable: ${app.trust.immutableRelease ? t.detail.yesLabel : t.detail.noLabel}`,
    `Attestation: ${app.trust.hasAttestation ? t.detail.yesLabel : t.detail.noLabel}`,
  ];
  if (app.trust.flathubVerified) {
    parts.push('Flathub Verified');
  }
  if (app.trust.fdroidListed) {
    parts.push('F-Droid');
  }
  return parts.join(' · ');
}

function resolveTrustDisplay(app: AppEntity, t: Messages): {
  statusTone: 'green' | 'gray' | 'red';
  statusLabel: string;
  statusProLabel: string;
} {
  if (app.trust.frozen) {
    return { statusTone: 'red', statusLabel: t.trust.frozenSimple, statusProLabel: t.trust.frozenSimple };
  }
  if (app.trust.tier === 'A') {
    return { statusTone: 'green', statusLabel: t.trust.verifiedSimple, statusProLabel: t.trust.tierAPro };
  }
  if (app.trust.tier === 'B') {
    return { statusTone: 'green', statusLabel: t.trust.verifiedSimple, statusProLabel: t.trust.tierBPro };
  }
  return { statusTone: 'gray', statusLabel: t.trust.directSimple, statusProLabel: t.trust.tierCPro };
}

function buildTechRows(
  app: AppEntity,
  statusProLabel: string,
  badgeRel: string,
  t: Messages,
  astroSite?: URL,
): DetailTableRow[] {
  return [
    { label: t.detail.fieldTrust, value: statusProLabel },
    { label: t.detail.fieldCrossRegistry, value: formatCrossRegistry(app.trust.crossRegistry, t) },
    { label: t.detail.fieldProvenance, value: formatProvenance(app, t) },
    {
      label: t.detail.fieldRepoPin,
      value: `${app.repo} (repo_id=${app.repoDatabaseId}, owner_id=${app.ownerId})`,
      mono: true,
    },
    {
      label: t.detail.fieldLicense,
      value: app.license.osiApproved
        ? `${app.license.spdxId} (${t.detail.osiApproved})`
        : app.license.spdxId,
      mono: true,
    },
    {
      label: t.detail.fieldBadgeAndFeed,
      href: withBase(`api/v1/feeds/${app.id}.xml`),
      linkText: t.detail.atomFeedLink,
      copyValue: withSite(badgeRel, astroSite),
      copyLabel: t.detail.svgBadgeLabel,
      copiedLabel: t.detail.copiedBtn,
      note: t.detail.watchGithubHint,
    },
  ];
}

function buildMirrorPayload(app: AppEntity): Record<string, MirrorAssetOption> {
  const map: Record<string, MirrorAssetOption> = {};
  for (const target of DEVICE_TARGETS) {
    const resolved = resolveAssetForTarget(app, target);
    if (resolved) {
      map[target] = {
        url: resolved.asset.downloadUrl,
        fileName: resolved.asset.name,
        sha256: resolved.asset.sha256 ?? null,
        os: targetToOs(target),
      };
    }
  }
  return map;
}

export function buildDetailPageModel(
  app: AppEntity,
  locale: Locale,
  astroSite?: URL,
): DetailPageModel {
  const t = getMessages(locale);
  const trustDisplay = resolveTrustDisplay(app, t);
  const plan = buildTargetActionPlan(app);
  const badgeRel = `api/v1/badges/${app.id}.svg`;
  const osList: PlatformOs[] = ['macos', 'windows', 'android', 'linux'];

  return {
    ...trustDisplay,
    plan,
    notes: osList.flatMap((os) => {
      const text = localizeNote(app.notes[os], locale);
      return text ? [{ os, text }] : [];
    }),
    commands: buildNativeCommands(app),
    androidInfo: buildAndroidTracking(app),
    checksumRows: plan.groups.map((group) => ({
      targetsAttr: group.targets.join(' '),
      sha256: group.asset.sha256 ?? null,
      truncated: truncateSha256(group.asset.sha256),
      virusTotalUrl: getVirusTotalUrl(group.asset.sha256),
    })),
    techRows: buildTechRows(app, trustDisplay.statusProLabel, badgeRel, t, astroSite),
    packageGroups: app.assetGroups.map((group) => ({
      heading: `${group.os} / ${group.arch}`,
      assets: [...(group.recommended ? [group.recommended] : []), ...group.alternatives],
    })),
    mirrorPayload: buildMirrorPayload(app),
    badgeUrl: withBase(badgeRel),
  };
}
