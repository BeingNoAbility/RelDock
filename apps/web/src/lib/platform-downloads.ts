import type { AppEntity, ReleaseAssetMatch } from '@reldock/schema';
import { getMessages, type Locale } from '../i18n';
import {
  DEVICE_TARGETS,
  resolveAssetForTarget,
  type DeviceTarget,
} from './targets';

export interface PlatformDownloadRow {
  target: DeviceTarget | 'linux-arm64';
  matchTargets: DeviceTarget[];
  label: string;
  proTag: string;
  asset: ReleaseAssetMatch;
  formatLabel: string;
  isCompatFallback: boolean;
}

const FORMAT_LABELS: Record<string, string> = {
  appimage: '.AppImage',
  dmg: '.dmg',
  pkg: '.pkg',
  exe: '.exe',
  msi: '.msi',
  msix: '.msix',
  apk: '.apk',
  deb: '.deb',
  rpm: '.rpm',
  zip: '.zip',
  '7z': '.7z',
  'tar.gz': '.tar.gz',
  'tar.xz': '.tar.xz',
};

export function formatPackageFormat(format: string): string {
  const key = format.trim().toLowerCase();
  return FORMAT_LABELS[key] ?? `.${key}`;
}

function appendLinuxArm64Row(
  rows: PlatformDownloadRow[],
  app: AppEntity,
  locale: Locale,
): void {
  const linuxArm = app.assetGroups.find(
    (g) => g.os === 'linux' && g.arch === 'arm64' && g.recommended !== null,
  )?.recommended;
  if (!linuxArm) {
    return;
  }
  const hasSameLinuxUrl = rows.some(
    (r) => r.asset.os === 'linux' && r.asset.downloadUrl === linuxArm.downloadUrl,
  );
  if (hasSameLinuxUrl) {
    return;
  }
  rows.push({
    target: 'linux-arm64',
    matchTargets: [],
    label: locale === 'zh' ? 'Linux（ARM64）' : 'Linux (ARM64)',
    proTag: 'arm64',
    asset: linuxArm,
    formatLabel: formatPackageFormat(linuxArm.format),
    isCompatFallback: false,
  });
}

export function buildPlatformDownloadRows(
  app: AppEntity,
  locale: Locale,
): PlatformDownloadRow[] {
  const t = getMessages(locale);
  const winArm = resolveAssetForTarget(app, 'windows-arm64');
  const winArmIsFallback = Boolean(winArm?.isCompatFallback);
  const rows: PlatformDownloadRow[] = [];

  for (const target of DEVICE_TARGETS) {
    if (target === 'windows-arm64' && winArmIsFallback) {
      continue;
    }
    const resolved = resolveAssetForTarget(app, target);
    if (!resolved) {
      continue;
    }
    const matchTargets: DeviceTarget[] =
      target === 'windows-x64' && winArmIsFallback
        ? ['windows-x64', 'windows-arm64']
        : [target];

    rows.push({
      target,
      matchTargets,
      label: t.targets[target].simple,
      proTag: t.targets[target].proTag,
      asset: resolved.asset,
      formatLabel: formatPackageFormat(resolved.asset.format),
      isCompatFallback: resolved.isCompatFallback,
    });
  }

  appendLinuxArm64Row(rows, app, locale);
  return rows;
}
