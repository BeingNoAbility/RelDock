import type {
  AssetOverrides,
  EcosystemLinks,
  PlatformOs,
  ReleaseAssetMatch,
} from '@reldock/schema';

export interface ExportableApp {
  id: string;
  name: string;
  repo: string;
  latestTag?: string;
  platforms?: readonly PlatformOs[];
  ecosystems?: EcosystemLinks;
  assetOverrides?: AssetOverrides;
  release?: {
    tag: string;
    htmlUrl?: string;
  };
  assets?: readonly ReleaseAssetMatch[];
}

export interface TextExportResult {
  content: string;
  includedIds: string[];
  skippedIds: string[];
}

export interface CommandExportResult {
  commands: string[];
  script: string;
  includedIds: string[];
  skippedIds: string[];
}
