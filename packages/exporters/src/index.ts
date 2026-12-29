export type { CommandExportResult, ExportableApp, TextExportResult } from './types.js';
export {
  exportUbundleV2,
  type UbundleExportOptions,
  type UbundleExportResult,
  type UbundleManagerKey,
} from './ubundle.js';
export {
  exportBrewfile,
  exportFlatpakCommands,
  exportScoopCommands,
  exportWingetImport,
  type ScoopExportResult,
  type WingetExportResult,
  type WingetImportDocument,
} from './desktop-managers.js';
export {
  buildObtainiumAppEntry,
  buildObtainiumDeepLink,
  exportObtainiumBatch,
  type ObtainiumBatchExportResult,
  type ObtainiumDeepLinkResult,
} from './obtainium.js';
export { exportOpml, type OpmlExportOptions } from './opml.js';
export {
  MAX_SHARE_HASH_LENGTH,
  SHARE_HASH_PREFIX,
  decodeShareStack,
  encodeShareStack,
  type DecodeShareStackResult,
  type EncodeShareStackInput,
  type EncodeShareStackResult,
} from './share-hash.js';
