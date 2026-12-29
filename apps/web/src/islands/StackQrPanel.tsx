import { useMemo } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import { buildLocalQrSvg } from '../lib/qr-svg';

export interface StackQrPanelProps {
  locale: Locale;
  shareUrl: string;
  onClose: () => void;
}

export function StackQrPanel({ locale, shareUrl, onClose }: StackQrPanelProps) {
  const t = getMessages(locale).stack;
  const qr = useMemo(() => buildLocalQrSvg(shareUrl), [shareUrl]);

  if (!qr.ok && qr.reason === 'empty') {
    return null;
  }

  return (
    <div class="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-canvas)] p-4">
      {qr.ok ? (
        <div class="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <div class="rd-qr-frame">
            <svg
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              shape-rendering="crispEdges"
              role="img"
              aria-label={t.qrAriaLabel}
              class="rd-qr-svg"
            >
              <rect width={qr.size} height={qr.size} fill="#FFFFFF" />
              <path d={qr.path} fill="#18181B" />
            </svg>
          </div>
          <div class="min-w-0 flex-1 space-y-3">
            <p class="m-0 text-xs leading-relaxed text-[var(--color-muted)]">{t.qrHint}</p>
            <button type="button" onClick={onClose} class="rd-btn-secondary text-xs">
              {t.hideQrBtn}
            </button>
          </div>
        </div>
      ) : (
        <div class="space-y-3">
          <p class="m-0 text-xs leading-relaxed text-[var(--color-muted)]">{t.qrTooLongHint}</p>
          <button type="button" onClick={onClose} class="rd-btn-secondary text-xs">
            {t.hideQrBtn}
          </button>
        </div>
      )}
    </div>
  );
}
