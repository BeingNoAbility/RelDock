import { encodeShareStack } from '@reldock/exporters';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import { copyToClipboard, downloadTextFile } from '../lib/client-runtime';
import type { StackCatalogApp } from '../lib/stack-catalog';
import { setInstalledApps, type InstalledAppsMap } from '../lib/storage';
import { StackQrPanel } from './StackQrPanel';

interface StackSharePanelProps {
  locale: Locale;
  catalog: readonly StackCatalogApp[];
  installed: InstalledAppsMap;
  savedIds: readonly string[];
}

function mergeImportedBackup(
  raw: string,
  installed: InstalledAppsMap,
  catalogMap: ReadonlyMap<string, StackCatalogApp>,
): { merged: InstalledAppsMap; count: number } | null {
  const parsed = JSON.parse(raw) as { installed?: Record<string, { tag?: unknown }> };
  const source = parsed.installed;
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return null;
  }
  const merged: InstalledAppsMap = { ...installed };
  let count = 0;
  for (const [id, rec] of Object.entries(source)) {
    const item = catalogMap.get(id);
    if (!item) {
      continue;
    }
    const tag = typeof rec?.tag === 'string' && rec.tag.trim() ? rec.tag.trim() : item.latestTag;
    merged[id] = { tag, savedAt: new Date().toISOString() };
    count += 1;
  }
  return count > 0 ? { merged, count } : null;
}

function exportBackupJson(installed: InstalledAppsMap): void {
  const payload = { schemaVersion: 1, exportedAt: new Date().toISOString(), installed };
  downloadTextFile('reldock-my-apps.json', `${JSON.stringify(payload, null, 2)}\n`, 'application/json;charset=utf-8');
}

interface BackupControlsProps {
  locale: Locale;
  catalogMap: ReadonlyMap<string, StackCatalogApp>;
  installed: InstalledAppsMap;
  disabled: boolean;
}

function BackupControls({ locale, catalogMap, installed, disabled }: BackupControlsProps) {
  const t = getMessages(locale).stack;
  const [notice, setNotice] = useState('');
  const [isError, setIsError] = useState(false);

  const onImport = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    void file.text().then((raw) => {
      try {
        const res = mergeImportedBackup(raw, installed, catalogMap);
        if (!res) throw new Error('invalid');
        setInstalledApps(res.merged);
        setIsError(false);
        setNotice(t.backupSuccess(res.count));
      } catch {
        setIsError(true);
        setNotice(t.backupError);
      } finally {
        input.value = '';
      }
    });
  };

  return (
    <div class="space-y-2.5 border-t border-[var(--color-border)] pt-4">
      <h3 class="m-0 text-xs font-semibold text-[var(--color-ink)]">{t.backupHeading}</h3>
      <div class="flex flex-wrap items-center gap-2.5">
        <button type="button" disabled={disabled} onClick={() => exportBackupJson(installed)} class="rd-btn-secondary text-xs disabled:opacity-50">
          {t.exportBackupBtn}
        </button>
        <label class="rd-btn-secondary cursor-pointer text-xs">
          <span>{t.importBackupBtn}</span>
          <input type="file" accept="application/json,.json" onChange={onImport} class="sr-only" />
        </label>
      </div>
      {notice && <p class={`m-0 text-xs ${isError ? 'text-[var(--color-dot-red)]' : 'text-[var(--color-dot-green)]'}`}>{notice}</p>}
    </div>
  );
}

function buildShareLink(
  savedIds: readonly string[],
  title: string,
  allowedIds: ReadonlySet<string>,
): { url: string; error: string } {
  if (savedIds.length === 0) return { url: '', error: '' };
  try {
    const encoded = encodeShareStack({ ids: savedIds, title: title.trim() || undefined }, allowedIds);
    const originPath = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
    return { url: `${originPath}${encoded.hash}`, error: '' };
  } catch (err) {
    return { url: '', error: (err as Error).message };
  }
}

function useShareControls(savedIds: readonly string[], allowedIds: ReadonlySet<string>) {
  const [title, setTitle] = useState('');
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [shareError, setShareError] = useState('');
  const share = useMemo(() => buildShareLink(savedIds, title, allowedIds), [savedIds, title, allowedIds]);

  useEffect(() => {
    if (savedIds.length === 0) setShowQr(false);
  }, [savedIds.length]);

  const onCopyShare = () => {
    if (savedIds.length === 0) return;
    if (share.error) { setShareError(share.error); return; }
    setShareError('');
    void copyToClipboard(share.url).then((ok) => {
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const onToggleQr = () => {
    if (savedIds.length === 0) return;
    if (!showQr && share.error) { setShareError(share.error); return; }
    setShareError('');
    setShowQr((prev) => !prev);
  };

  return {
    title, copied, showQr, shareUrl: share.url,
    visibleError: shareError || (showQr ? share.error : ''),
    onTitleInput: (next: string) => { setTitle(next); setShareError(''); },
    onCopyShare, onToggleQr, closeQr: () => setShowQr(false),
  };
}

export function StackSharePanel({ locale, catalog, installed, savedIds }: StackSharePanelProps) {
  const t = getMessages(locale).stack;
  const catalogMap = useMemo(() => new Map(catalog.map((a) => [a.id, a])), [catalog]);
  const allowedIds = useMemo(() => new Set(catalog.map((a) => a.id)), [catalog]);
  const ctrl = useShareControls(savedIds, allowedIds);
  const empty = savedIds.length === 0;

  return (
    <section class="rd-card space-y-5 p-5">
      <div class="space-y-3">
        <div>
          <h2 class="m-0 text-sm font-semibold text-[var(--color-ink)]">{t.shareHeading}</h2>
          <p class="mt-0.5 mb-0 text-xs text-[var(--color-muted)]">{t.shareDesc}</p>
        </div>
        <div class="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            maxLength={48}
            value={ctrl.title}
            onInput={(e) => ctrl.onTitleInput((e.target as HTMLInputElement).value)}
            placeholder={t.shareTitlePlaceholder}
            class="flex-1 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-canvas)] px-3 py-2 text-xs text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
          />
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" disabled={empty} onClick={ctrl.onCopyShare} class="rd-btn-primary text-xs disabled:opacity-50">
              {ctrl.copied ? t.shareCopiedBtn : t.copyShareLinkBtn}
            </button>
            <button type="button" disabled={empty} aria-expanded={ctrl.showQr ? 'true' : 'false'} onClick={ctrl.onToggleQr} class="rd-btn-secondary text-xs disabled:opacity-50">
              {t.showQrBtn}
            </button>
          </div>
        </div>
        {ctrl.visibleError && <p class="m-0 text-xs text-[var(--color-dot-red)]">{ctrl.visibleError}</p>}
        {ctrl.showQr && !empty && ctrl.shareUrl && (
          <StackQrPanel locale={locale} shareUrl={ctrl.shareUrl} onClose={ctrl.closeQr} />
        )}
      </div>
      <BackupControls locale={locale} catalogMap={catalogMap} installed={installed} disabled={empty} />
    </section>
  );
}
