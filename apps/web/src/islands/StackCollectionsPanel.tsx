import type { CollectionEntry } from '@reldock/schema';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import type { CollectionImportOutcome, StackCatalogApp } from '../lib/stack-catalog';
import type { InstalledAppsMap } from '../lib/storage';

export interface CollectionFeedback {
  collectionId: string;
  message: string;
}

export interface StackCollectionsPanelProps {
  locale: Locale;
  collections: readonly CollectionEntry[];
  catalogById: ReadonlyMap<string, StackCatalogApp>;
  installed: InstalledAppsMap;
  hasSavedApps: boolean;
  feedback?: CollectionFeedback | null;
  onImportCollection: (collection: CollectionEntry) => CollectionImportOutcome;
}

function isCollectionAllSaved(
  collection: CollectionEntry,
  catalogById: ReadonlyMap<string, StackCatalogApp>,
  installed: InstalledAppsMap,
): boolean {
  let eligible = 0;
  for (const id of collection.apps) {
    const app = catalogById.get(id);
    if (!app || app.frozen) continue;
    eligible += 1;
    if (!installed[id]) return false;
  }
  return eligible > 0;
}

function CollectionCard(props: {
  locale: Locale;
  collection: CollectionEntry;
  catalogById: ReadonlyMap<string, StackCatalogApp>;
  installed: InstalledAppsMap;
  feedbackMessage: string | null;
  onImport: () => void;
}) {
  const { locale, collection, catalogById, installed, feedbackMessage, onImport } = props;
  const t = getMessages(locale).stack;
  const appNames = collection.apps
    .map((id) => catalogById.get(id)?.name)
    .filter((name): name is string => Boolean(name));
  const allSaved = isCollectionAllSaved(collection, catalogById, installed);

  return (
    <article
      data-collection-card={collection.id}
      class="flex flex-col justify-between gap-3 rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-4"
    >
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <h3 class="m-0 text-sm font-semibold text-[var(--color-ink)]">{collection.name[locale]}</h3>
          <span class="rd-mono shrink-0 text-[11px] text-[var(--color-muted)]">
            {t.collectionsCountBadge(appNames.length)}
          </span>
        </div>
        <p class="m-0 text-xs leading-relaxed text-[var(--color-muted)]">{collection.description[locale]}</p>
        <div class="flex flex-wrap gap-1.5 pt-0.5">
          {appNames.map((name) => (
            <span
              key={name}
              class="rounded-[6px] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] text-[var(--color-ink)]"
            >
              {name}
            </span>
          ))}
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2.5">
        <button
          type="button"
          data-import-collection={collection.id}
          onClick={onImport}
          class={allSaved ? 'rd-btn-secondary text-xs' : 'rd-btn-primary text-xs'}
        >
          {allSaved ? t.collectionsAlreadySavedBtn : t.collectionsImportBtn}
        </button>
        {feedbackMessage && (
          <span role="status" aria-live="polite" class="text-xs font-medium text-[var(--color-brand)]">
            {feedbackMessage}
          </span>
        )}
      </div>
    </article>
  );
}

function CollectionsDisclosure(props: {
  locale: Locale;
  feedback: CollectionFeedback | null;
  grid: ComponentChildren;
}) {
  const { locale, feedback, grid } = props;
  const t = getMessages(locale).stack;
  return (
    <details class="rd-disclosure rd-card overflow-hidden" data-collections-panel="collapsed">
      <summary class="flex items-center justify-between gap-3 px-5 py-4 text-sm font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-canvas)]">
        <span class="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <span>{t.collectionsCollapsedTitle}</span>
          {feedback && (
            <span role="status" aria-live="polite" class="text-xs font-medium text-[var(--color-brand)]">
              {feedback.message}
            </span>
          )}
        </span>
        <span class="rd-chevron shrink-0 text-xs text-[var(--color-muted)]" aria-hidden="true">▸</span>
      </summary>
      <div class="space-y-3 border-t border-[var(--color-border)] p-5">
        <p class="m-0 text-xs text-[var(--color-muted)]">{t.collectionsSubheading}</p>
        {grid}
      </div>
    </details>
  );
}

export function StackCollectionsPanel(props: StackCollectionsPanelProps) {
  const { locale, collections, catalogById, installed, hasSavedApps, feedback, onImportCollection } = props;
  const t = getMessages(locale).stack;
  const [localFeedback, setLocalFeedback] = useState<CollectionFeedback | null>(null);
  if (collections.length === 0) return null;

  const activeFeedback = feedback !== undefined ? feedback : localFeedback;
  const handleImport = (col: CollectionEntry) => {
    const res = onImportCollection(col);
    const message = t.collectionsImportResult(res.addedCount, res.alreadySavedCount, res.skippedFrozenCount);
    setLocalFeedback({ collectionId: col.id, message });
  };

  const grid = (
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {collections.map((col) => (
        <CollectionCard
          key={col.id}
          locale={locale}
          collection={col}
          catalogById={catalogById}
          installed={installed}
          feedbackMessage={activeFeedback?.collectionId === col.id ? activeFeedback.message : null}
          onImport={() => handleImport(col)}
        />
      ))}
    </div>
  );

  if (hasSavedApps) return <CollectionsDisclosure locale={locale} feedback={activeFeedback} grid={grid} />;
  return (
    <section class="rd-card space-y-4 p-5" data-collections-panel="expanded">
      <div>
        <h2 class="m-0 text-sm font-semibold text-[var(--color-ink)]">{t.collectionsHeading}</h2>
        <p class="mt-0.5 mb-0 text-xs text-[var(--color-muted)]">{t.collectionsSubheading}</p>
      </div>
      {grid}
    </section>
  );
}
