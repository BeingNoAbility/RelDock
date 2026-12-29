import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSiteBaseUrl } from './emit-xml-svg.js';
import { runSyncPipeline } from './sync-runner.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(THIS_DIR, '..', '..', '..');

async function main(): Promise<void> {
  const siteBaseUrl = resolveSiteBaseUrl();
  const summary = await runSyncPipeline({
    rootDir: ROOT_DIR,
    siteBaseUrl,
  });
  const { stats } = summary.snapshot;
  console.log(
    `[reldock:sync] Synced ${stats.total} apps (Tier A=${stats.tierA}, Tier B=${stats.tierB}, Tier C=${stats.tierC}, Frozen=${stats.frozen})`,
  );
  console.log(
    `[reldock:sync] Cross-registry: verified=${stats.crossRegistryVerified}, pending=${stats.crossRegistryPending}, unavailable=${stats.crossRegistryUnavailable}, mismatch=${stats.crossRegistryMismatch}`,
  );
  const origins = stats.iconOrigins;
  const originSuffix = origins
    ? ` (iconUrl=${origins['icon-url']}, flathub=${origins.flathub}, fdroid=${origins.fdroid}, org=${origins['org-avatar']}, monogram=${origins['fallback-monogram']})`
    : '';
  console.log(
    `[reldock:sync] Icons: fetched=${stats.iconsFetched}, fallback=${stats.iconsFallback}${originSuffix} | latest-versions.json=${summary.emit.latestVersionsBytes}B (gzip ${summary.emit.latestVersionsGzipBytes}B)`,
  );
  if (summary.warnings.length > 0) {
    console.log(`[reldock:sync] Warnings (${summary.warnings.length}):`);
    for (const warn of summary.warnings) {
      console.log(`  - ${warn}`);
    }
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[reldock:sync] Failed: ${message}`);
  process.exitCode = 1;
});
