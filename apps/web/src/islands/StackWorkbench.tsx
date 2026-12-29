import { decodeShareStack, SHARE_HASH_PREFIX } from '@reldock/exporters';
import type { LatestVersions } from '@reldock/schema';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Locale } from '../i18n';
import { fetchLatestVersions } from '../lib/client-runtime';
import type { StackCatalogApp } from '../lib/stack-catalog';
import {
  getClientBasePath,
  getInstalledApps,
  markInstalledAppTag,
  setInstalledApps,
  STATE_CHANGE_EVENT,
  type InstalledAppsMap,
} from '../lib/storage';
import { QuickAddSearch } from './QuickAddSearch';
import {
  SavedAppsList,
  SharedStackBanner,
  UpdateStatusBanner,
  type SharedPreview,
  type StackAppRow,
} from './StackItemsList';
import { StackProExporters } from './StackProExporters';
import { StackSharePanel } from './StackSharePanel';

export interface StackWorkbenchProps {
  locale: Locale;
  catalog: StackCatalogApp[];
  catalogUrl: string;
}

function parseSharedHash(allowedIds: ReadonlySet<string>): {
  preview: SharedPreview | null;
  invalid: boolean;
} {
  const hash = window.location.hash;
  if (!hash.startsWith(SHARE_HASH_PREFIX)) {
    return { preview: null, invalid: false };
  }
  const decoded = decodeShareStack(hash, { allowedCatalogIds: allowedIds, strictCatalog: true });
  return decoded.ok
    ? { preview: { title: decoded.payload.title, ids: decoded.payload.ids }, invalid: false }
    : { preview: null, invalid: true };
}

function buildRows(
  installed: InstalledAppsMap,
  catalogById: ReadonlyMap<string, StackCatalogApp>,
  latest: LatestVersions | null,
): StackAppRow[] {
  const list: StackAppRow[] = [];
  for (const [id, rec] of Object.entries(installed)) {
    const app = catalogById.get(id);
    if (!app) {
      continue;
    }
    const live = latest?.[id];
    const latestTag = live?.tag ?? app.latestTag;
    const releaseUrl = live?.url ?? app.releaseUrl;
    const frozen = live?.frozen ?? app.frozen;
    list.push({ app, savedTag: rec.tag, latestTag, releaseUrl, hasUpdate: !frozen && latestTag !== rec.tag });
  }
  return list.sort(
    (a, b) => Number(b.hasUpdate) - Number(a.hasUpdate) || a.app.name.localeCompare(b.app.name),
  );
}

function mergeSharedIds(
  ids: readonly string[],
  installed: InstalledAppsMap,
  catalogById: ReadonlyMap<string, StackCatalogApp>,
  latest: LatestVersions | null,
): InstalledAppsMap {
  const next: InstalledAppsMap = { ...installed };
  for (const id of ids) {
    const app = !next[id] ? catalogById.get(id) : undefined;
    if (app) {
      next[id] = { tag: latest?.[id]?.tag ?? app.latestTag, savedAt: new Date().toISOString() };
    }
  }
  return next;
}

export function StackWorkbench({ locale, catalog, catalogUrl }: StackWorkbenchProps) {
  const catalogById = useMemo(() => new Map(catalog.map((a) => [a.id, a])), [catalog]);
  const allowedIds = useMemo(() => new Set(catalog.map((a) => a.id)), [catalog]);
  const [installed, setInstalled] = useState<InstalledAppsMap>(() => getInstalledApps());
  const [latest, setLatest] = useState<LatestVersions | null>(null);
  const [fetchError, setFetchError] = useState(false);
  const [shared, setShared] = useState(() => parseSharedHash(allowedIds));

  useEffect(() => {
    const syncLocal = () => setInstalled(getInstalledApps());
    const syncHash = () => setShared(parseSharedHash(allowedIds));
    window.addEventListener(STATE_CHANGE_EVENT, syncLocal);
    window.addEventListener('hashchange', syncHash);
    void fetchLatestVersions(getClientBasePath())
      .then((data) => { setLatest(data); setFetchError(false); })
      .catch(() => setFetchError(true));
    return () => {
      window.removeEventListener(STATE_CHANGE_EVENT, syncLocal);
      window.removeEventListener('hashchange', syncHash);
    };
  }, [allowedIds]);

  const rows = useMemo(() => buildRows(installed, catalogById, latest), [installed, catalogById, latest]);
  const selectedApps = rows.map((r) => r.app);
  const clearShared = () => {
    window.history.replaceState(null, '', window.location.pathname);
    setShared({ preview: null, invalid: false });
  };

  return (
    <div class="space-y-5">
      <SharedStackBanner
        locale={locale}
        preview={shared.preview}
        invalid={shared.invalid}
        catalogById={catalogById}
        onImport={() => {
          if (shared.preview) {
            setInstalledApps(mergeSharedIds(shared.preview.ids, installed, catalogById, latest));
          }
          clearShared();
        }}
        onDismiss={clearShared}
      />
      <UpdateStatusBanner locale={locale} totalSaved={rows.length} updateCount={rows.filter((r) => r.hasUpdate).length} loading={!latest && !fetchError} fetchError={fetchError} />
      <QuickAddSearch
        locale={locale}
        unsavedApps={catalog.filter((a) => !installed[a.id])}
        onAdd={(id) => {
          const chosen = catalogById.get(id);
          if (chosen) {
            markInstalledAppTag(chosen.id, latest?.[chosen.id]?.tag ?? chosen.latestTag);
          }
        }}
      />
      <SavedAppsList locale={locale} rows={rows} catalogUrl={catalogUrl} />
      <StackSharePanel locale={locale} catalog={catalog} installed={installed} savedIds={selectedApps.map((a) => a.id)} />
      <StackProExporters locale={locale} selectedApps={selectedApps} />
    </div>
  );
}
