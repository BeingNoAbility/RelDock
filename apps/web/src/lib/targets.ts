import type { AppEntity, PlatformOs, ReleaseAssetMatch } from '@reldock/schema';

export const DEVICE_TARGETS = [
  'macos-arm64',
  'macos-x64',
  'windows-x64',
  'windows-arm64',
  'android-arm64',
  'linux-x64',
] as const;

export type DeviceTarget = (typeof DEVICE_TARGETS)[number];

const TARGET_SET = new Set<string>(DEVICE_TARGETS);

export function isDeviceTarget(value: string): value is DeviceTarget {
  return TARGET_SET.has(value);
}

export function targetToOs(target: DeviceTarget): PlatformOs {
  if (target.startsWith('macos-')) {
    return 'macos';
  }
  if (target.startsWith('windows-')) {
    return 'windows';
  }
  if (target.startsWith('android-')) {
    return 'android';
  }
  return 'linux';
}

export interface ResolvedTargetAsset {
  target: DeviceTarget;
  asset: ReleaseAssetMatch;
  isCompatFallback: boolean;
}

const ARCH_FALLBACKS: Record<DeviceTarget, readonly string[]> = {
  'macos-arm64': ['arm64', 'universal', 'unknown', 'x64'],
  'macos-x64': ['x64', 'universal', 'unknown'],
  'windows-x64': ['x64', 'universal', 'unknown'],
  'windows-arm64': ['arm64', 'universal', 'unknown', 'x64'],
  'android-arm64': ['arm64', 'universal', 'unknown'],
  'linux-x64': ['x64', 'universal', 'unknown'],
};

export function resolveAssetForTarget(
  app: AppEntity,
  target: DeviceTarget,
): ResolvedTargetAsset | null {
  const os = targetToOs(target);
  const candidates = app.assetGroups.filter((g) => g.os === os && g.recommended !== null);
  if (candidates.length === 0) {
    return null;
  }
  const order = ARCH_FALLBACKS[target];
  for (let i = 0; i < order.length; i += 1) {
    const desiredArch = order[i];
    const group = candidates.find((g) => g.arch === desiredArch);
    if (group?.recommended) {
      const isCompat = i === order.length - 1 && desiredArch === 'x64' && target.endsWith('arm64');
      return { target, asset: group.recommended, isCompatFallback: isCompat };
    }
  }
  return null;
}

export interface TargetActionGroup {
  targets: DeviceTarget[];
  asset: ReleaseAssetMatch;
  isCompatFallback: boolean;
}

export interface AppTargetActionPlan {
  groups: TargetActionGroup[];
  unsupportedTargets: DeviceTarget[];
  supportedTargets: DeviceTarget[];
}

export function buildTargetActionPlan(app: AppEntity): AppTargetActionPlan {
  const byUrl = new Map<string, TargetActionGroup>();
  const unsupportedTargets: DeviceTarget[] = [];
  const supportedTargets: DeviceTarget[] = [];

  for (const target of DEVICE_TARGETS) {
    const resolved = resolveAssetForTarget(app, target);
    if (!resolved) {
      unsupportedTargets.push(target);
      continue;
    }
    supportedTargets.push(target);
    const key = `${resolved.asset.downloadUrl}|${resolved.isCompatFallback ? '1' : '0'}`;
    const existing = byUrl.get(key);
    if (existing) {
      existing.targets.push(target);
    } else {
      byUrl.set(key, {
        targets: [target],
        asset: resolved.asset,
        isCompatFallback: resolved.isCompatFallback,
      });
    }
  }

  return {
    groups: [...byUrl.values()],
    unsupportedTargets,
    supportedTargets,
  };
}
