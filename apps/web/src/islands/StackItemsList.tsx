import { getMessages, type Locale } from '../i18n';
import type { StackCatalogApp } from '../lib/stack-catalog';
import { markInstalledAppTag, removeInstalledApp } from '../lib/storage';

export interface StackAppRow {
  app: StackCatalogApp;
  savedTag: string;
  latestTag: string;
  releaseUrl: string;
  hasUpdate: boolean;
  frozen?: boolean;
}

export interface SharedPreview {
  title?: string;
  ids: string[];
}

export function SharedStackBanner({
  locale,
  preview,
  invalid,
  catalogById,
  onImport,
  onDismiss,
}: {
  locale: Locale;
  preview: SharedPreview | null;
  invalid: boolean;
  catalogById: ReadonlyMap<string, StackCatalogApp>;
  onImport: () => void;
  onDismiss: () => void;
}) {
  const t = getMessages(locale).stack;
  if (invalid) {
    return (
      <div class="rd-card flex items-center justify-between gap-3 p-4 text-xs text-[var(--color-dot-red)]">
        <span>{t.sharedInvalidError}</span>
        <button type="button" onClick={onDismiss} class="rd-btn-secondary text-xs">
          {t.sharedDismissBtn}
        </button>
      </div>
    );
  }
  if (!preview) {
    return null;
  }
  return (
    <div class="rd-card space-y-3 border-[var(--color-brand)] p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="m-0 text-sm font-semibold text-[var(--color-ink)]">
          {t.sharedBannerTitle(preview.title, preview.ids.length)}
        </h2>
        <div class="flex items-center gap-2">
          <button type="button" onClick={onImport} class="rd-btn-primary text-xs">
            {t.sharedImportBtn}
          </button>
          <button type="button" onClick={onDismiss} class="rd-btn-secondary text-xs">
            {t.sharedDismissBtn}
          </button>
        </div>
      </div>
      <div class="flex flex-wrap gap-1.5">
        {preview.ids.map((id) => (
          <span
            key={id}
            class="rounded-[8px] border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1 text-xs text-[var(--color-ink)]"
          >
            {catalogById.get(id)?.name ?? id}
          </span>
        ))}
      </div>
    </div>
  );
}

export function UpdateStatusBanner({
  locale,
  totalSaved,
  updateCount,
  loading,
  fetchError,
}: {
  locale: Locale;
  totalSaved: number;
  updateCount: number;
  loading: boolean;
  fetchError: boolean;
}) {
  const t = getMessages(locale).stack;
  const dotClass =
    totalSaved === 0 ? 'rd-dot-gray' : updateCount > 0 ? 'rd-dot-amber' : 'rd-dot-green';
  let text = t.bannerUpToDate;
  if (totalSaved === 0) {
    text = t.bannerEmpty;
  } else if (loading) {
    text = t.checkingUpdates;
  } else if (updateCount > 0) {
    text = t.bannerUpdates(updateCount);
  }

  return (
    <section class="rd-card flex flex-wrap items-center justify-between gap-3 p-5">
      <div class="flex items-center gap-2.5">
        <span class={`rd-dot ${dotClass}`} aria-hidden="true" />
        <span class="text-sm font-semibold text-[var(--color-ink)]">{text}</span>
      </div>
      {fetchError && <span class="text-xs text-[var(--color-muted)]">{t.bannerFetchError}</span>}
    </section>
  );
}

function SavedAppRowItem({ locale, row }: { locale: Locale; row: StackAppRow }) {
  const messages = getMessages(locale);
  const t = messages.stack;
  const { app, savedTag, latestTag, releaseUrl } = row;
  const isFrozen = Boolean(row.frozen ?? row.app.frozen);
  const hasUpdate = !isFrozen && row.hasUpdate;
  const dotClass = isFrozen ? 'rd-dot-red' : hasUpdate ? 'rd-dot-amber' : 'rd-dot-green';
  const statusLabel = isFrozen
    ? messages.trust.frozenSimple
    : hasUpdate
      ? t.updateAvailableTag
      : t.upToDateTag;
  return (
    <div class="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex min-w-0 items-center gap-3.5">
        <a href={app.detailUrl} class="rd-icon-tray">
          <img src={app.iconUrl} alt={`${app.name} icon`} width="48" height="48" class="h-9 w-9 object-contain" />
        </a>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <a href={app.detailUrl} class="text-sm font-semibold text-[var(--color-ink)] hover:text-[var(--color-brand)]">
              {app.name}
            </a>
            <span class="inline-flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
              <span class={`rd-dot ${dotClass}`} aria-hidden="true" />
              <span>{statusLabel}</span>
            </span>
          </div>
          <div class="rd-mono mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
            {hasUpdate ? (
              <span>
                {savedTag} → <strong class="font-semibold text-[var(--color-ink)]">{latestTag}</strong>
              </span>
            ) : (
              <span>{t.installedPrefix}: {savedTag}</span>
            )}
            {!isFrozen && (
              <>
                <span>·</span>
                <a href={releaseUrl} target="_blank" rel="noopener noreferrer" class="font-sans text-[var(--color-brand)] hover:underline">
                  {t.viewReleaseLink} ↗
                </a>
              </>
            )}
          </div>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        {hasUpdate && (
          <button type="button" onClick={() => markInstalledAppTag(app.id, latestTag)} class="rd-btn-primary text-xs">
            {t.markUpdatedBtn}
          </button>
        )}
        <button type="button" onClick={() => removeInstalledApp(app.id)} class="rd-btn-secondary text-xs">
          {t.removeBtn}
        </button>
      </div>
    </div>
  );
}

export function SavedAppsList({
  locale,
  rows,
  catalogUrl,
}: {
  locale: Locale;
  rows: readonly StackAppRow[];
  catalogUrl: string;
}) {
  const t = getMessages(locale).stack;
  if (rows.length === 0) {
    return (
      <section class="rd-card space-y-3 p-8 text-center">
        <p class="m-0 text-sm text-[var(--color-muted)]">{t.emptyBody}</p>
        <a href={catalogUrl} class="rd-btn-primary text-xs">
          {t.browseCatalogBtn}
        </a>
      </section>
    );
  }
  return (
    <section class="rd-card divide-y divide-[var(--color-border)] overflow-hidden">
      {rows.map((row) => (
        <SavedAppRowItem key={row.app.id} locale={locale} row={row} />
      ))}
    </section>
  );
}
