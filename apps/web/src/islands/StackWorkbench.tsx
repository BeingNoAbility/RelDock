import { decodeShareStack, SHARE_HASH_PREFIX } from '@reldock/exporters';
import type { CollectionEntry, LatestVersions } from '@reldock/schema';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import { fetchLatestVersions } from '../lib/client-runtime';
import {
  mergeCollectionApps,
  type CollectionImportOutcome,
  type StackCatalogApp,
} from '../lib/stack-catalog';
import {
  getClientBasePath,
  getInstalledApps,
  markInstalledAppTag,
  setInstalledApps,
  STATE_CHANGE_EVENT,
  type InstalledAppsMap,
} from '../lib/storage';
import { QuickAddSearch } from './QuickAddSearch';
import { StackCollectionsPanel, type CollectionFeedback } from './StackCollectionsPanel';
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
  collections?: CollectionEntry[];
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
    list.push({ app, savedTag: rec.tag, latestTag, releaseUrl, hasUpdate: !frozen && latestTag !== rec.tag, frozen });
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
    if (app && !(latest?.[id]?.frozen ?? app.frozen)) {
      next[id] = { tag: latest?.[id]?.tag ?? app.latestTag, savedAt: new Date().toISOString() };
    }
  }
  return next;
}

function useStackSyncState(allowedIds: ReadonlySet<string>) {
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

  return { installed, latest, fetchError, shared, setShared };
}

function applyCollectionImport(
  col: CollectionEntry,
  locale: Locale,
  installed: InstalledAppsMap,
  catalogById: ReadonlyMap<string, StackCatalogApp>,
  latest: LatestVersions | null,
  setFeedback: (fb: CollectionFeedback) => void,
): CollectionImportOutcome {
  const res = mergeCollectionApps(col.apps, installed, catalogById, latest);
  if (res.addedCount > 0) setInstalledApps(res.nextInstalled);
  const message = getMessages(locale).stack.collectionsImportResult(
    res.addedCount,
    res.alreadySavedCount,
    res.skippedFrozenCount,
  );
  setFeedback({ collectionId: col.id, message });
  return {
    addedCount: res.addedCount,
    alreadySavedCount: res.alreadySavedCount,
    skippedFrozenCount: res.skippedFrozenCount,
  };
}

export function StackWorkbench({
  locale,
  catalog,
  collections = [],
  catalogUrl,
}: StackWorkbenchProps) {
  const catalogById = useMemo(() => new Map(catalog.map((a) => [a.id, a])), [catalog]);
  const allowedIds = useMemo(() => new Set(catalog.map((a) => a.id)), [catalog]);
  const { installed, latest, fetchError, shared, setShared } = useStackSyncState(allowedIds);
  const [collectionFeedback, setCollectionFeedback] = useState<CollectionFeedback | null>(null);
  const rows = useMemo(() => buildRows(installed, catalogById, latest), [installed, catalogById, latest]);
  const selectedApps = rows.map((r) => r.app);
  const exportableApps = useMemo(() => rows.filter((r) => !r.frozen).map((r) => r.app), [rows]);
  const hasSavedApps = rows.length > 0;
  const clearShared = () => {
    window.history.replaceState(null, '', window.location.pathname);
    setShared({ preview: null, invalid: false });
  };
  const onImportShared = () => {
    if (shared.preview) setInstalledApps(mergeSharedIds(shared.preview.ids, installed, catalogById, latest));
    clearShared();
  };
  const onQuickAdd = (id: string) => {
    const chosen = catalogById.get(id);
    if (chosen) markInstalledAppTag(chosen.id, latest?.[chosen.id]?.tag ?? chosen.latestTag);
  };
  const collectionsPanel = (
    <StackCollectionsPanel
      locale={locale} collections={collections} catalogById={catalogById}
      installed={installed} hasSavedApps={hasSavedApps} feedback={collectionFeedback}
      onImportCollection={(col) => applyCollectionImport(col, locale, installed, catalogById, latest, setCollectionFeedback)}
    />
  );

  return (
    <div class="space-y-5">
      <SharedStackBanner locale={locale} preview={shared.preview} invalid={shared.invalid} catalogById={catalogById} onImport={onImportShared} onDismiss={clearShared} />
      <UpdateStatusBanner locale={locale} totalSaved={rows.length} updateCount={rows.filter((r) => r.hasUpdate).length} loading={!latest && !fetchError} fetchError={fetchError} />
      <QuickAddSearch locale={locale} unsavedApps={catalog.filter((a) => !installed[a.id])} onAdd={onQuickAdd} />
      {!hasSavedApps && collectionsPanel}
      <SavedAppsList locale={locale} rows={rows} catalogUrl={catalogUrl} />
      {hasSavedApps && collectionsPanel}
      <StackSharePanel locale={locale} catalog={catalog} installed={installed} savedIds={selectedApps.map((a) => a.id)} />
      <StackProExporters locale={locale} selectedApps={exportableApps} />
    </div>
  );
}
