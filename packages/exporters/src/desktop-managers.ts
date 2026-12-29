import {
  SAFE_BREW_CASK,
  SAFE_FLATHUB_ID,
  SAFE_SCOOP_SPEC,
  SAFE_WINGET_ID,
  assertSafeId,
  sanitizePlainLine,
} from './sanitize.js';
import type { CommandExportResult, ExportableApp, TextExportResult } from './types.js';

export interface WingetImportDocument {
  $schema: string;
  CreationDate: string;
  Sources: Array<{
    Packages: Array<{ PackageIdentifier: string }>;
    SourceDetails: {
      Argument: string;
      Identifier: string;
      Name: string;
      Type: string;
    };
  }>;
}

export interface WingetExportResult {
  data: WingetImportDocument;
  json: string;
  includedIds: string[];
  skippedIds: string[];
}

export interface ScoopExportResult extends CommandExportResult {
  buckets: string[];
}

export function exportBrewfile(apps: readonly ExportableApp[]): TextExportResult {
  const lines: string[] = ['# RelDock macOS Brewfile (run: brew bundle --file=Brewfile)'];
  const includedIds: string[] = [];
  const skippedIds: string[] = [];
  const seen = new Set<string>();

  for (const app of apps) {
    if (seen.has(app.id)) {
      continue;
    }
    seen.add(app.id);
    const cask = app.ecosystems?.homebrewCask;
    if (!cask) {
      skippedIds.push(app.id);
      continue;
    }
    const safeCask = assertSafeId(cask, SAFE_BREW_CASK, 'homebrewCask');
    lines.push(`cask "${safeCask}" # ${sanitizePlainLine(app.name, 60)}`);
    includedIds.push(app.id);
  }

  return { content: `${lines.join('\n')}\n`, includedIds, skippedIds };
}

export function exportWingetImport(
  apps: readonly ExportableApp[],
  creationDate = new Date().toISOString(),
): WingetExportResult {
  const packages: Array<{ PackageIdentifier: string }> = [];
  const includedIds: string[] = [];
  const skippedIds: string[] = [];
  const seen = new Set<string>();

  for (const app of apps) {
    if (seen.has(app.id)) {
      continue;
    }
    seen.add(app.id);
    const wingetId = app.ecosystems?.winget;
    if (!wingetId) {
      skippedIds.push(app.id);
      continue;
    }
    packages.push({
      PackageIdentifier: assertSafeId(wingetId, SAFE_WINGET_ID, 'winget'),
    });
    includedIds.push(app.id);
  }

  const data: WingetImportDocument = {
    $schema: 'https://aka.ms/winget-packages.schema.2.0.json',
    CreationDate: creationDate,
    Sources: [
      {
        Packages: packages,
        SourceDetails: {
          Argument: 'https://cdn.winget.microsoft.com/cache',
          Identifier: 'Microsoft.Winget.Source_8wekyb3d8bbwe',
          Name: 'winget',
          Type: 'Microsoft.PreIndexed.Package',
        },
      },
    ],
  };

  return { data, json: `${JSON.stringify(data, null, 2)}\n`, includedIds, skippedIds };
}

export function exportScoopCommands(apps: readonly ExportableApp[]): ScoopExportResult {
  const bucketSet = new Set<string>();
  const installCmds: string[] = [];
  const includedIds: string[] = [];
  const skippedIds: string[] = [];
  const seen = new Set<string>();

  for (const app of apps) {
    if (seen.has(app.id)) {
      continue;
    }
    seen.add(app.id);
    const rawScoop = app.ecosystems?.scoop;
    if (!rawScoop) {
      skippedIds.push(app.id);
      continue;
    }
    const spec = assertSafeId(rawScoop, SAFE_SCOOP_SPEC, 'scoop');
    const [bucket] = spec.includes('/') ? spec.split('/') : ['main'];
    if (bucket && bucket !== 'main') {
      bucketSet.add(bucket);
    }
    installCmds.push(`scoop install ${spec}`);
    includedIds.push(app.id);
  }

  const buckets = [...bucketSet].sort();
  const bucketCmds = buckets.map((b) => `scoop bucket add ${b}`);
  const commands = [...bucketCmds, ...installCmds];
  return {
    buckets,
    commands,
    script: commands.length > 0 ? `${commands.join('\n')}\n` : '',
    includedIds,
    skippedIds,
  };
}

export function exportFlatpakCommands(apps: readonly ExportableApp[]): CommandExportResult {
  const appIds: string[] = [];
  const includedIds: string[] = [];
  const skippedIds: string[] = [];
  const seen = new Set<string>();

  for (const app of apps) {
    if (seen.has(app.id)) {
      continue;
    }
    seen.add(app.id);
    const flathubId = app.ecosystems?.flathub;
    if (!flathubId) {
      skippedIds.push(app.id);
      continue;
    }
    appIds.push(assertSafeId(flathubId, SAFE_FLATHUB_ID, 'flathub'));
    includedIds.push(app.id);
  }

  const commands =
    appIds.length === 0
      ? []
      : [
          'flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo',
          ...appIds.map((id) => `flatpak install -y flathub ${id}`),
        ];

  return {
    commands,
    script: commands.length > 0 ? `${commands.join('\n')}\n` : '',
    includedIds,
    skippedIds,
  };
}
