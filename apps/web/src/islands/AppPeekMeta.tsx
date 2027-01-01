import type { AppEntity } from '@reldock/schema';
import { getMessages, type Locale } from '../i18n';
import type { PeekViewModel } from '../lib/peek-client';
import { parseSafeMarkdown } from '../lib/safe-markdown';
import { SafeMarkdown } from './SafeMarkdown';

function PeekSourceLinks({
  app,
  model,
  locale,
}: {
  app: AppEntity;
  model: PeekViewModel;
  locale: Locale;
}) {
  const t = getMessages(locale).peek;
  const safeReleaseUrl = app.trust.frozen ? null : model.releaseUrl;
  if (!model.repoUrl && !model.homepageUrl && !safeReleaseUrl) {
    return null;
  }
  return (
    <div
      class="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs"
      aria-label={t.sourceLinksLabel}
    >
      {model.repoUrl && (
        <a
          href={model.repoUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="rd-mono font-medium text-[var(--color-brand)] hover:underline"
        >
          {app.repo} ↗
        </a>
      )}
      {model.homepageUrl && (
        <a
          href={model.homepageUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="text-[var(--color-muted)] transition-colors hover:text-[var(--color-brand)] hover:underline"
        >
          {t.officialWebsite} ↗
        </a>
      )}
      {safeReleaseUrl && (
        <a
          href={safeReleaseUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="text-[var(--color-muted)] transition-colors hover:text-[var(--color-brand)] hover:underline"
        >
          {t.releasePage} ↗
        </a>
      )}
    </div>
  );
}

function PeekReleaseSummary({
  blocks,
  releaseUrl,
  locale,
}: {
  blocks: ReturnType<typeof parseSafeMarkdown>;
  releaseUrl: string | null;
  locale: Locale;
}) {
  const t = getMessages(locale).peek;
  if (blocks.length === 0) {
    return null;
  }
  return (
    <details class="rd-disclosure overflow-hidden rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)]">
      <summary class="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-[var(--color-ink)] transition-colors hover:bg-[#ECEFF3]">
        <span>{t.releaseSummaryToggle}</span>
        <span class="rd-chevron text-xs text-[var(--color-muted)]" aria-hidden="true">
          ▸
        </span>
      </summary>
      <div class="space-y-3 border-t border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-3">
        <div class="max-h-72 overflow-y-auto pr-1">
          <SafeMarkdown blocks={blocks} />
        </div>
        {releaseUrl && (
          <div class="border-t border-[var(--color-border)] pt-2">
            <a
              href={releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-brand)] hover:underline"
            >
              {t.fullChangelogLink} ↗
            </a>
          </div>
        )}
      </div>
    </details>
  );
}

export function AppPeekMeta({
  app,
  model,
  locale,
}: {
  app: AppEntity;
  model: PeekViewModel;
  locale: Locale;
}) {
  const t = getMessages(locale);
  const isFrozen = app.trust.frozen;
  const summaryBlocks = isFrozen ? [] : parseSafeMarkdown(model.releaseSummary);
  return (
    <section class="space-y-2.5 border-t border-[var(--color-border)] pt-3.5">
      <PeekSourceLinks app={app} model={model} locale={locale} />

      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-muted)]">
        <span>
          <span class="rd-mono text-[var(--color-ink)]">{app.license.spdxId}</span>
          {app.license.osiApproved && <span> · {t.detail.osiApproved}</span>}
        </span>
        {model.publishedDate && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {t.detail.releasedPrefix} <span class="rd-mono">{model.publishedDate}</span>
            </span>
          </>
        )}
      </div>

      {model.alternativesTo.length > 0 && (
        <p class="m-0 text-xs text-[var(--color-muted)]">
          {t.detail.similarToPrefix}
          {model.alternativesTo.join(' · ')}
        </p>
      )}

      {!isFrozen && (
        <PeekReleaseSummary blocks={summaryBlocks} releaseUrl={model.releaseUrl} locale={locale} />
      )}
    </section>
  );
}
