import type { AppEntity, PlatformOs } from '@reldock/schema';

export interface PackageManagerCommand {
  id: string;
  label: string;
  os: PlatformOs;
  command: string;
}

export interface AndroidStoreLinks {
  fdroidUrl: string | null;
  izzyUrl: string | null;
}

export function buildNativeCommands(app: AppEntity): PackageManagerCommand[] {
  const cmds: PackageManagerCommand[] = [];
  const eco = app.ecosystems;

  if (eco.homebrewCask) {
    cmds.push({
      id: 'brew',
      label: 'Homebrew (macOS)',
      os: 'macos',
      command: `brew install --cask ${eco.homebrewCask}`,
    });
  }
  if (eco.winget) {
    cmds.push({
      id: 'winget',
      label: 'WinGet (Windows)',
      os: 'windows',
      command: `winget install --id ${eco.winget} -e`,
    });
  }
  if (eco.scoop) {
    cmds.push({
      id: 'scoop',
      label: 'Scoop (Windows)',
      os: 'windows',
      command: `scoop install ${eco.scoop}`,
    });
  }
  if (eco.flathub) {
    cmds.push({
      id: 'flatpak',
      label: 'Flathub (Linux)',
      os: 'linux',
      command: `flatpak install flathub ${eco.flathub}`,
    });
  }
  return cmds;
}

export function buildAndroidStoreLinks(app: AppEntity): AndroidStoreLinks | null {
  const fdroidUrl = app.ecosystems.fdroid
    ? `https://f-droid.org/packages/${encodeURIComponent(app.ecosystems.fdroid)}/`
    : null;
  const izzyUrl = app.ecosystems.izzyOnDroid
    ? `https://apt.izzysoft.de/fdroid/index/apk/${encodeURIComponent(app.ecosystems.izzyOnDroid)}`
    : null;
  if (!fdroidUrl && !izzyUrl) {
    return null;
  }
  return { fdroidUrl, izzyUrl };
}

export function getVirusTotalUrl(sha256: string | null | undefined): string | null {
  if (!sha256 || !/^[a-fA-F0-9]{64}$/.test(sha256.trim())) {
    return null;
  }
  return `https://www.virustotal.com/gui/file/${sha256.trim().toLowerCase()}`;
}
