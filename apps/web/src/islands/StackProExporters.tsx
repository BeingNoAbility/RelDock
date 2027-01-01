import {
  exportBrewfile,
  exportFlatpakCommands,
  exportObtainiumBatch,
  exportOpml,
  exportScoopCommands,
  exportUbundleV2,
  exportWingetImport,
} from '@reldock/exporters';
import { useMemo, useState } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import { copyToClipboard, downloadTextFile } from '../lib/client-runtime';
import type { StackCatalogApp } from '../lib/stack-catalog';
import { getClientBasePath } from '../lib/storage';

type ExportFormatId =
  | 'ubundle'
  | 'brewfile'
  | 'winget'
  | 'scoop'
  | 'flatpak'
  | 'obtainium'
  | 'opml';

interface ExportOptionMeta {
  id: ExportFormatId;
  label: string;
  filename: string;
  mime: string;
}

const EXPORT_OPTIONS: readonly ExportOptionMeta[] = [
  { id: 'ubundle', label: 'UniGetUI (.ubundle)', filename: 'reldock.ubundle', mime: 'application/json' },
  { id: 'brewfile', label: 'Brewfile (macOS)', filename: 'Brewfile', mime: 'text/plain' },
  { id: 'winget', label: 'winget-import.json', filename: 'winget-import.json', mime: 'application/json' },
  { id: 'scoop', label: 'Scoop', filename: 'scoop-install.ps1', mime: 'text/plain' },
  { id: 'flatpak', label: 'Flatpak', filename: 'flatpak-install.sh', mime: 'text/plain' },
  { id: 'obtainium', label: 'Obtainium JSON', filename: 'obtainium-import.json', mime: 'application/json' },
  { id: 'opml', label: 'OPML Feeds', filename: 'reldock-feeds.opml', mime: 'text/xml' },
];

interface GeneratedExport {
  content: string;
  included: number;
  skipped: number;
}

function resolveSiteBaseUrl(): string {
  const base = getClientBasePath().replace(/\/+$/, '');
  const origin = window.location.origin;
  if (/^https?:\/\//i.test(origin)) {
    return `${origin}${base}`;
  }
  const metaSite =
    document.querySelector('meta[name="reldock-site"]')?.getAttribute('content') ||
    'https://reldock.local';
  return `${metaSite.replace(/\/+$/, '')}${base}`;
}

function buildExportOutput(
  format: ExportFormatId,
  apps: readonly StackCatalogApp[],
): GeneratedExport {
  if (format === 'ubundle') {
    const res = exportUbundleV2(apps);
    return { content: res.json, included: res.includedIds.length, skipped: res.skippedIds.length };
  }
  if (format === 'brewfile') {
    const res = exportBrewfile(apps);
    return { content: res.content, included: res.includedIds.length, skipped: res.skippedIds.length };
  }
  if (format === 'winget') {
    const res = exportWingetImport(apps);
    return { content: res.json, included: res.includedIds.length, skipped: res.skippedIds.length };
  }
  if (format === 'scoop') {
    const res = exportScoopCommands(apps);
    return { content: res.script, included: res.includedIds.length, skipped: res.skippedIds.length };
  }
  if (format === 'flatpak') {
    const res = exportFlatpakCommands(apps);
    return { content: res.script, included: res.includedIds.length, skipped: res.skippedIds.length };
  }
  if (format === 'obtainium') {
    const res = exportObtainiumBatch(apps);
    return { content: res.json, included: res.includedIds.length, skipped: res.skippedIds.length };
  }
  const res = exportOpml(apps, { siteBaseUrl: resolveSiteBaseUrl() });
  return { content: res.content, included: res.includedIds.length, skipped: res.skippedIds.length };
}

function ExportPreviewBox({
  locale,
  meta,
  generated,
}: {
  locale: Locale;
  meta: ExportOptionMeta;
  generated: GeneratedExport;
}) {
  const t = getMessages(locale);
  const [copied, setCopied] = useState(false);

  if (generated.included === 0) {
    return (
      <p class="m-0 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-3.5 text-xs text-[var(--color-muted)]">
        {t.stack.noEligibleApps}
      </p>
    );
  }

  const onCopy = () => {
    void copyToClipboard(generated.content).then((ok) => {
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }
    });
  };

  return (
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs text-[var(--color-muted)]">
          {t.stack.includedSummary(generated.included, generated.skipped)}
        </span>
        <div class="flex items-center gap-2">
          <button type="button" onClick={onCopy} class="rd-btn-secondary text-xs">
            {copied ? t.detail.copiedBtn : t.detail.copyBtn}
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile(meta.filename, generated.content, `${meta.mime};charset=utf-8`)}
            class="rd-btn-primary text-xs"
          >
            {t.stack.downloadFileBtn} ({meta.filename})
          </button>
        </div>
      </div>
      <pre class="rd-mono m-0 max-h-72 overflow-auto rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-3.5 text-[11px] leading-relaxed text-[var(--color-ink)]">
        <code>{generated.content}</code>
      </pre>
    </div>
  );
}

export function StackProExporters({
  locale,
  selectedApps,
}: {
  locale: Locale;
  selectedApps: readonly StackCatalogApp[];
}) {
  const t = getMessages(locale).stack;
  const [format, setFormat] = useState<ExportFormatId>('ubundle');
  const activeMeta = EXPORT_OPTIONS.find((opt) => opt.id === format) ?? EXPORT_OPTIONS[0]!;
  const safeApps = useMemo(() => selectedApps.filter((a) => !a.frozen), [selectedApps]);
  const generated = useMemo(() => buildExportOutput(format, safeApps), [format, safeApps]);

  return (
    <section data-pro-only class="rd-card space-y-4 p-5">
      <div>
        <h2 class="m-0 text-sm font-semibold text-[var(--color-ink)]">{t.proExportHeading}</h2>
        <p class="mt-0.5 mb-0 text-xs text-[var(--color-muted)]">{t.proExportDesc}</p>
      </div>
      <div class="flex flex-wrap gap-1.5" role="tablist">
        {EXPORT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={opt.id === format}
            onClick={() => setFormat(opt.id)}
            class={`rd-pill ${opt.id === format ? 'rd-pill-active' : ''}`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <ExportPreviewBox locale={locale} meta={activeMeta} generated={generated} />
    </section>
  );
}
