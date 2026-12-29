import type { AppEntity } from '@reldock/schema';
import { useState } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import { copyToClipboard } from '../lib/client-runtime';
import type { PackageManagerCommand } from '../lib/native-commands';
import type { PeekViewModel } from '../lib/peek-client';

function CopyMiniButton({
  text, label, copiedLabel,
}: {
  text: string;
  label: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  const onCopy = () => {
    void copyToClipboard(text).then((ok) => {
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <button type="button" onClick={onCopy} class="rd-btn-secondary shrink-0 px-2 py-0.5 text-[11px]">
      {copied ? copiedLabel : label}
    </button>
  );
}

function ProCommandsList({
  commands, copyLabel, copiedLabel,
}: {
  commands: readonly PackageManagerCommand[];
  copyLabel: string;
  copiedLabel: string;
}) {
  if (commands.length === 0) {
    return null;
  }
  return (
    <div class="space-y-2">
      {commands.map((cmd) => (
        <div key={cmd.id} class="rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5">
          <div class="mb-1 flex items-center justify-between gap-2">
            <span class="text-[11px] font-medium text-[var(--color-muted)]">{cmd.label}</span>
            <CopyMiniButton text={cmd.command} label={copyLabel} copiedLabel={copiedLabel} />
          </div>
          <pre class="rd-mono m-0 overflow-x-auto text-xs text-[var(--color-ink)]"><code>{cmd.command}</code></pre>
        </div>
      ))}
    </div>
  );
}

function ProShaRow({ model, locale }: { model: PeekViewModel; locale: Locale }) {
  const t = getMessages(locale).detail;
  if (!model.resolved) {
    return null;
  }
  return (
    <div class="flex flex-wrap items-center justify-between gap-2">
      <dt class="text-[var(--color-muted)]">{t.fieldSha256}</dt>
      <dd class="m-0 flex flex-wrap items-center gap-1.5">
        {model.sha256 ? (
          <>
            <span class="rd-mono text-[var(--color-ink)]" title={model.sha256}>{model.truncatedSha256}</span>
            <CopyMiniButton text={model.sha256} label={t.copyBtn} copiedLabel={t.copiedBtn} />
            {model.virusTotalUrl && (
              <a href={model.virusTotalUrl} target="_blank" rel="noopener noreferrer" class="font-medium text-[var(--color-brand)] hover:underline">
                VT ↗
              </a>
            )}
          </>
        ) : (
          <span class="text-[var(--color-muted)]">{t.noDigestAvailable}</span>
        )}
      </dd>
    </div>
  );
}

export function AppPeekProSection({
  app, model, locale,
}: {
  app: AppEntity;
  model: PeekViewModel;
  locale: Locale;
}) {
  const t = getMessages(locale);
  return (
    <section
      data-pro-only
      class="space-y-3 rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-3.5 text-xs"
    >
      <div class="font-semibold text-[var(--color-ink)]">{t.peek.proSectionHeading}</div>
      <ProCommandsList commands={model.osCommands} copyLabel={t.detail.copyBtn} copiedLabel={t.detail.copiedBtn} />
      {model.androidStores && (
        <div class="flex flex-wrap items-center gap-2">
          {model.androidStores.fdroidUrl && (
            <a href={model.androidStores.fdroidUrl} target="_blank" rel="noopener noreferrer" class="rd-btn-secondary px-2.5 py-1 text-xs">
              {t.detail.fdroidLink} ↗
            </a>
          )}
          {model.androidStores.izzyUrl && (
            <a href={model.androidStores.izzyUrl} target="_blank" rel="noopener noreferrer" class="rd-btn-secondary px-2.5 py-1 text-xs">
              {t.detail.izzyLink} ↗
            </a>
          )}
        </div>
      )}
      <dl class="m-0 space-y-2 border-t border-[var(--color-border)] pt-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <dt class="text-[var(--color-muted)]">{t.peek.trustLabel}</dt>
          <dd class="m-0 font-medium text-[var(--color-ink)]">{model.statusProLabel}</dd>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <dt class="text-[var(--color-muted)]">{t.peek.repoLabel}</dt>
          <dd class="rd-mono m-0 text-[var(--color-ink)]">{app.repo}</dd>
        </div>
        <ProShaRow model={model} locale={locale} />
      </dl>
    </section>
  );
}
