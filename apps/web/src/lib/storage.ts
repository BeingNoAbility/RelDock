import { isDeviceTarget, type DeviceTarget } from './targets';

export type UiMode = 'simple' | 'pro';

export interface InstalledAppRecord {
  tag: string;
  savedAt: string;
}

export type InstalledAppsMap = Record<string, InstalledAppRecord>;

export interface MirrorConfig {
  enabled: boolean;
  prefix: string;
}

export const STATE_CHANGE_EVENT = 'reldock:state-change';

export function getClientStoragePrefix(): string {
  const meta = document.querySelector('meta[name="reldock-storage-prefix"]');
  return meta?.getAttribute('content')?.trim() || 'reldock';
}

export function getClientBasePath(): string {
  const meta = document.querySelector('meta[name="reldock-base"]');
  const raw = meta?.getAttribute('content')?.trim() || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function key(suffix: string): string {
  return `${getClientStoragePrefix()}:${suffix}`;
}

function safeGet(suffix: string): string | null {
  try {
    return window.localStorage.getItem(key(suffix));
  } catch {
    return null;
  }
}

function safeSet(suffix: string, value: string): void {
  try {
    window.localStorage.setItem(key(suffix), value);
  } catch {
    // Ignore quota or private-mode restrictions.
  }
}

function emitChange(): void {
  window.dispatchEvent(new CustomEvent(STATE_CHANGE_EVENT));
}

export function getActiveTarget(): DeviceTarget {
  const fromDom = document.documentElement.dataset.target ?? '';
  if (isDeviceTarget(fromDom)) {
    return fromDom;
  }
  const stored = safeGet('target') ?? '';
  return isDeviceTarget(stored) ? stored : 'windows-x64';
}

export function setActiveTarget(target: DeviceTarget): void {
  document.documentElement.dataset.target = target;
  safeSet('target', target);
  safeSet('target-confirmed', '1');
  emitChange();
}

export function isTargetConfirmed(): boolean {
  return safeGet('target-confirmed') === '1';
}

export function confirmTarget(): void {
  safeSet('target-confirmed', '1');
  emitChange();
}

export function getActiveMode(): UiMode {
  return document.documentElement.dataset.mode === 'pro' ? 'pro' : 'simple';
}

export function setActiveMode(mode: UiMode): void {
  document.documentElement.dataset.mode = mode;
  safeSet('mode', mode);
  emitChange();
}

export function getInstalledApps(): InstalledAppsMap {
  const raw = safeGet('installed');
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: InstalledAppsMap = {};
    for (const [id, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (val && typeof val === 'object' && typeof (val as { tag?: unknown }).tag === 'string') {
        const entry = val as { tag: string; savedAt?: unknown };
        clean[id] = {
          tag: entry.tag,
          savedAt: typeof entry.savedAt === 'string' ? entry.savedAt : new Date().toISOString(),
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function setInstalledApps(next: InstalledAppsMap): void {
  safeSet('installed', JSON.stringify(next));
  emitChange();
}

export function toggleInstalledApp(id: string, currentTag: string): boolean {
  const current = getInstalledApps();
  if (current[id]) {
    delete current[id];
    setInstalledApps(current);
    return false;
  }
  current[id] = { tag: currentTag, savedAt: new Date().toISOString() };
  setInstalledApps(current);
  return true;
}

export function markInstalledAppTag(id: string, tag: string): void {
  const current = getInstalledApps();
  current[id] = { tag, savedAt: new Date().toISOString() };
  setInstalledApps(current);
}

export function removeInstalledApp(id: string): void {
  const current = getInstalledApps();
  if (current[id]) {
    delete current[id];
    setInstalledApps(current);
  }
}

export function getMirrorConfig(): MirrorConfig {
  const raw = safeGet('mirror');
  if (!raw) {
    return { enabled: false, prefix: '' };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MirrorConfig>;
    return {
      enabled: parsed.enabled === true,
      prefix: typeof parsed.prefix === 'string' ? parsed.prefix : '',
    };
  } catch {
    return { enabled: false, prefix: '' };
  }
}

export function setMirrorConfig(config: MirrorConfig): void {
  safeSet('mirror', JSON.stringify(config));
  emitChange();
}
