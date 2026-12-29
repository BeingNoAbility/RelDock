import type { AppEntity } from '@reldock/schema';
import { formatBytes, getMessages, type Locale } from '../i18n';
import type { PeekViewModel } from '../lib/peek-client';
import { toggleInstalledApp } from '../lib/storage';
import { AppPeekMeta } from './AppPeekMeta';
import { AppPeekProSection } from './AppPeekProSection';

function PeekSaveButton({
  app,
  locale,
  isSaved,
}: {
  app: AppEntity;
  locale: Locale;
  isSaved: boolean;
}) {
  const t = getMessages(locale).home;
  return (
    <button
      type="button"
      onClick={() => toggleInstalledApp(app.id, app.release.tag)}
      aria-pressed={isSaved ? 'true' : 'false'}
      class={`rd-btn-secondary text-xs ${isSaved ? 'rd-btn-saved' : ''}`}
    >
      {isSaved ? t.savedBtn : t.saveBtn}
    </button>
  );
}

function PeekActionArea({
  app, model, locale, detailUrl, isSaved,
}: {
  app: AppEntity;
  model: PeekViewModel;
  locale: Locale;
  detailUrl: string;
  isSaved: boolean;
}) {
  const t = getMessages(locale);
  const saveEl = <PeekSaveButton app={app} locale={locale} isSaved={isSaved} />;

  if (app.trust.frozen) {
    return (
      <div class="space-y-3">
        <div class="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-3.5 text-xs text-[var(--color-dot-red)]">
          {t.detail.pausedNotice}
        </div>
        <div class="flex justify-end">{saveEl}</div>
      </div>
    );
  }
  if (!model.resolved) {
    return (
      <div class="space-y-3">
        <div class="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-3.5 text-xs text-[var(--color-muted)]">
          {t.detail.unsupportedNotice}
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <a href={detailUrl} class="rd-btn-secondary text-xs">{t.peek.unsupportedCta} ↗</a>
          {saveEl}
        </div>
      </div>
    );
  }
  return (
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-center gap-2.5">
        <a href={model.resolved.asset.downloadUrl} target="_blank" rel="noopener noreferrer" class="rd-btn-primary px-4 py-2 text-xs">
          {t.detail.downloadInstaller}
        </a>
        {saveEl}
        <span class="rd-mono text-xs text-[var(--color-muted)]">
          {model.resolved.asset.name} ({formatBytes(model.resolved.asset.size)})
        </span>
      </div>
      {model.resolved.isCompatFallback && (
        <p class="m-0 text-xs text-[var(--color-muted)]">{t.detail.compatFallbackNote(model.resolved.asset.arch)}</p>
      )}
    </div>
  );
}

export function AppPeekBody({
  app,
  model,
  locale,
  detailUrl,
  isSaved,
}: {
  app: AppEntity;
  model: PeekViewModel;
  locale: Locale;
  detailUrl: string;
  isSaved: boolean;
}) {
  const t = getMessages(locale);
  return (
    <div class="space-y-4">
      <p class="m-0 text-sm leading-relaxed text-[var(--color-ink)]">{app.i18n[locale]}</p>

      <div class="flex flex-wrap items-center gap-1.5">
        <span class="mr-1 text-xs font-medium text-[var(--color-muted)]">
          {t.peek.supportedSystemsLabel}
        </span>
        {app.platforms.map((os) => (
          <span
            key={os}
            class={`rounded-[8px] border px-2 py-0.5 text-xs ${
              os === model.currentOs
                ? 'border-[#C5D6E8] bg-[#EEF3F8] font-medium text-[var(--color-brand)]'
                : 'border-[var(--color-border)] bg-[var(--color-canvas)] text-[var(--color-muted)]'
            }`}
          >
            {t.osNames[os]}
          </span>
        ))}
      </div>

      <div class="border-t border-[var(--color-border)] pt-4">
        <PeekActionArea
          app={app}
          model={model}
          locale={locale}
          detailUrl={detailUrl}
          isSaved={isSaved}
        />
      </div>

      {model.installNote && (
        <div class="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] px-3.5 py-2.5 text-xs text-[var(--color-ink)]">
          <span class="font-semibold">
            {t.detail.installTipHeading}
            {locale === 'zh' ? '：' : ': '}
          </span>
          <span class="text-[var(--color-muted)]">{model.installNote}</span>
        </div>
      )}

      <AppPeekMeta app={app} model={model} locale={locale} />

      <AppPeekProSection model={model} locale={locale} />
    </div>
  );
}
