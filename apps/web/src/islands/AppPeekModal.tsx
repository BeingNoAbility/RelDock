import type { AppEntity } from '@reldock/schema';
import { useEffect, useRef, useState } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import {
  fetchAppDetail,
  getCachedAppDetail,
  resolvePeekModel,
  type PeekViewModel,
} from '../lib/peek-client';
import {
  getActiveTarget,
  getClientBasePath,
  getInstalledApps,
  STATE_CHANGE_EVENT,
} from '../lib/storage';
import type { DeviceTarget } from '../lib/targets';
import { AppPeekBody } from './AppPeekBody';

export interface PeekRequest {
  id: string;
  detailUrl: string;
  initialName?: string;
}

export interface AppPeekModalProps {
  locale: Locale;
  request: PeekRequest | null;
  onClose: () => void;
}

function usePeekDialogState(request: PeekRequest | null, onClose: () => void) {
  const [app, setApp] = useState<AppEntity | null>(() =>
    request ? (getCachedAppDetail(request.id) ?? null) : null,
  );
  const [error, setError] = useState(false);
  const [target, setTarget] = useState<DeviceTarget>(() => getActiveTarget());
  const [installed, setInstalled] = useState(() => getInstalledApps());

  useEffect(() => {
    if (!request) {
      setApp(null);
      setError(false);
      return;
    }
    let cancelled = false;
    setError(false);
    const cached = getCachedAppDetail(request.id);
    setApp(cached ?? null);
    if (!cached) {
      void fetchAppDetail(getClientBasePath(), request.id)
        .then((loaded) => { if (!cancelled) setApp(loaded); })
        .catch(() => { if (!cancelled) setError(true); });
    }
    return () => { cancelled = true; };
  }, [request]);

  useEffect(() => {
    if (!request) {
      return;
    }
    const syncState = () => {
      setTarget(getActiveTarget());
      setInstalled(getInstalledApps());
    };
    syncState();
    document.body.classList.add('rd-modal-open');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener(STATE_CHANGE_EVENT, syncState);
    return () => {
      document.body.classList.remove('rd-modal-open');
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(STATE_CHANGE_EVENT, syncState);
    };
  }, [request, onClose]);

  return {
    app: request && app?.id === request.id ? app : null,
    error,
    target,
    isSaved: Boolean(request && installed[request.id]),
  };
}

function PeekHeader({
  request, app, model, locale, onClose,
}: {
  request: PeekRequest;
  app: AppEntity | null;
  model: PeekViewModel | null;
  locale: Locale;
  onClose: () => void;
}) {
  const t = getMessages(locale).peek;
  return (
    <div class="mb-4 flex items-start justify-between gap-3 border-b border-[var(--color-border)] pb-4">
      <div class="flex min-w-0 flex-1 items-start gap-3">
        {app && model && (
          <div class="rd-icon-tray">
            <img src={model.iconUrl} alt={`${app.name} icon`} width="48" height="48" class="h-10 w-10 object-contain" />
          </div>
        )}
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <h2 id="rd-peek-title" class="m-0 truncate text-base font-semibold text-[var(--color-ink)]">
              {app?.name ?? request.initialName ?? request.id}
            </h2>
            {model && (
              <span class="inline-flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
                <span class={`rd-dot rd-dot-${model.statusTone}`} aria-hidden="true" />
                <span data-simple-only>{model.statusLabel}</span>
                <span data-pro-only>{model.statusProLabel}</span>
              </span>
            )}
          </div>
          {app && (
            <div class="rd-mono text-xs text-[var(--color-muted)]">
              {app.release.tag}
              {model?.recentLabel && <span class="rd-recent-label" title={model.recentDateTitle ?? undefined}>{model.recentLabel}</span>}
            </div>
          )}
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <a href={request.detailUrl} class="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-brand)]">
          {t.openFullPage} ↗
        </a>
        <button type="button" onClick={onClose} aria-label={t.closeLabel} class="rd-btn-secondary px-2 py-1 text-xs leading-none">
          ×
        </button>
      </div>
    </div>
  );
}

export function AppPeekModal({ locale, request, onClose }: AppPeekModalProps) {
  const t = getMessages(locale).peek;
  const panelRef = useRef<HTMLDivElement>(null);
  const state = usePeekDialogState(request, onClose);

  useEffect(() => {
    if (request) {
      panelRef.current?.focus({ preventScroll: true });
    }
  }, [request]);

  if (!request) {
    return null;
  }
  const model = state.app
    ? resolvePeekModel(state.app, state.target, locale, getClientBasePath())
    : null;

  return (
    <div
      class="rd-modal-backdrop fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rd-peek-title"
        tabIndex={-1}
        class="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-[20px] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-lg focus:outline-none sm:rounded-[16px] sm:p-6"
      >
        <PeekHeader
          request={request}
          app={state.app}
          model={model}
          locale={locale}
          onClose={onClose}
        />

        {state.app && model ? (
          <AppPeekBody
            app={state.app}
            model={model}
            locale={locale}
            detailUrl={request.detailUrl}
            isSaved={state.isSaved}
          />
        ) : state.error ? (
          <div class="space-y-3 py-4 text-center">
            <p class="m-0 text-xs text-[var(--color-muted)]">{t.loadError}</p>
            <a href={request.detailUrl} class="rd-btn-primary text-xs">
              {t.openFullPage} ↗
            </a>
          </div>
        ) : (
          <p class="m-0 py-6 text-center text-xs text-[var(--color-muted)]">{t.loading}</p>
        )}
      </div>
    </div>
  );
}
