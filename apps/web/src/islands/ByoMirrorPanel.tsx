import { useEffect, useState } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import { copyToClipboard } from '../lib/client-runtime';
import type { MirrorAssetOption } from '../lib/detail-view';
import { buildVerifiedMirrorCommand, normalizeMirrorPrefix } from '../lib/mirror-commands';
import {
  getActiveTarget,
  getMirrorConfig,
  setMirrorConfig,
  STATE_CHANGE_EVENT,
} from '../lib/storage';
import type { DeviceTarget } from '../lib/targets';

export interface ByoMirrorProps {
  locale: Locale;
  assetsByTarget: Record<string, MirrorAssetOption>;
}

function CommandPreview({
  command,
  hint,
  copyLabel,
  copiedLabel,
}: {
  command: string;
  hint: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  const onCopy = () => {
    void copyToClipboard(command).then((ok) => {
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }
    });
  };
  return (
    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[var(--color-muted)]">{hint}</span>
        <button type="button" onClick={onCopy} class="rd-btn-secondary px-2.5 py-1 text-xs">
          {copied ? copiedLabel : copyLabel}
        </button>
      </div>
      <pre class="rd-mono m-0 overflow-x-auto rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-[11px] leading-relaxed text-[var(--color-ink)]">
        <code>{command}</code>
      </pre>
    </div>
  );
}

interface MirrorFormBodyProps {
  locale: Locale;
  draftPrefix: string;
  savedPrefix: string;
  invalid: boolean;
  isAndroid: boolean;
  currentAsset: MirrorAssetOption | undefined;
  onDraftChange: (next: string) => void;
  onApply: (e: Event) => void;
  onReset: () => void;
}

function MirrorFormBody({
  locale,
  draftPrefix,
  savedPrefix,
  invalid,
  isAndroid,
  currentAsset,
  onDraftChange,
  onApply,
  onReset,
}: MirrorFormBodyProps) {
  const t = getMessages(locale).detail;
  const command =
    !isAndroid && savedPrefix && currentAsset?.sha256
      ? buildVerifiedMirrorCommand({
          os: currentAsset.os,
          mirrorPrefix: savedPrefix,
          originalUrl: currentAsset.url,
          fileName: currentAsset.fileName,
          sha256: currentAsset.sha256,
        })
      : null;

  if (isAndroid) {
    return (
      <div class="space-y-2 rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-3.5 text-[var(--color-muted)]">
        <p class="m-0">{t.byoMirrorDesktopOnly}</p>
      </div>
    );
  }
  return (
    <div class="space-y-3 rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-3.5">
      <p class="m-0 text-[var(--color-muted)]">{t.byoMirrorWarning}</p>
      <form onSubmit={onApply} class="flex flex-col gap-2 sm:flex-row">
        <input
          type="url"
          value={draftPrefix}
          onInput={(e) => onDraftChange((e.target as HTMLInputElement).value)}
          placeholder={t.byoMirrorPlaceholder}
          class="rd-mono flex-1 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-xs text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
        />
        <div class="flex items-center gap-2">
          <button type="submit" class="rd-btn-primary px-3 py-1.5 text-xs">{t.byoMirrorSaveBtn}</button>
          <button type="button" onClick={onReset} class="rd-btn-secondary px-3 py-1.5 text-xs">{t.byoMirrorResetBtn}</button>
        </div>
      </form>
      {invalid && <p class="m-0 text-[var(--color-dot-red)]">{t.byoMirrorInvalid}</p>}
      {savedPrefix && !currentAsset?.sha256 && <p class="m-0 text-[var(--color-muted)]">{t.byoMirrorNoDigest}</p>}
      {command && <CommandPreview command={command} hint={t.byoMirrorCommandHint} copyLabel={t.copyBtn} copiedLabel={t.copiedBtn} />}
    </div>
  );
}

function useMirrorState() {
  const [target, setTarget] = useState<DeviceTarget>(() => getActiveTarget());
  const [enabled, setEnabled] = useState<boolean>(() => getMirrorConfig().enabled);
  const [draftPrefix, setDraftPrefix] = useState<string>(() => getMirrorConfig().prefix);
  const [savedPrefix, setSavedPrefix] = useState<string>(() => getMirrorConfig().prefix);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    const onState = () => {
      setTarget(getActiveTarget());
      const cfg = getMirrorConfig();
      setEnabled(cfg.enabled);
      setSavedPrefix(cfg.prefix);
    };
    window.addEventListener(STATE_CHANGE_EVENT, onState);
    return () => window.removeEventListener(STATE_CHANGE_EVENT, onState);
  }, []);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    setMirrorConfig({ enabled: next, prefix: savedPrefix });
  };

  const apply = (e: Event) => {
    e.preventDefault();
    const normalized = normalizeMirrorPrefix(draftPrefix);
    if (!normalized) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setDraftPrefix(normalized);
    setSavedPrefix(normalized);
    setEnabled(true);
    setMirrorConfig({ enabled: true, prefix: normalized });
  };

  const reset = () => {
    setInvalid(false);
    setDraftPrefix('');
    setSavedPrefix('');
    setEnabled(false);
    setMirrorConfig({ enabled: false, prefix: '' });
  };

  return { target, enabled, draftPrefix, savedPrefix, invalid, setDraftPrefix, toggle, apply, reset };
}

export function ByoMirrorPanel({ locale, assetsByTarget }: ByoMirrorProps) {
  const t = getMessages(locale).detail;
  const s = useMirrorState();

  return (
    <div class="space-y-3 text-xs">
      <label class="inline-flex cursor-pointer items-center gap-2 font-medium text-[var(--color-ink)]">
        <input
          type="checkbox"
          checked={s.enabled}
          onChange={s.toggle}
          class="h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-brand)]"
        />
        <span>{t.byoMirrorToggle}</span>
      </label>
      {s.enabled && (
        <MirrorFormBody
          locale={locale}
          draftPrefix={s.draftPrefix}
          savedPrefix={s.savedPrefix}
          invalid={s.invalid}
          isAndroid={s.target === 'android-arm64'}
          currentAsset={assetsByTarget[s.target]}
          onDraftChange={s.setDraftPrefix}
          onApply={s.apply}
          onReset={s.reset}
        />
      )}
    </div>
  );
}
