import { render } from 'preact';
import type { Locale } from '../i18n';
import { AppPeekModal, type PeekRequest } from './AppPeekModal';

let lastTrigger: HTMLElement | null = null;
let currentLocale: Locale = 'zh';
let mountRoot: HTMLElement | null = null;

function renderModal(request: PeekRequest | null): void {
  if (!mountRoot) {
    return;
  }
  render(
    <AppPeekModal
      locale={currentLocale}
      request={request}
      onClose={closeAppPeek}
    />,
    mountRoot,
  );
}

export function closeAppPeek(): void {
  renderModal(null);
  if (lastTrigger && document.contains(lastTrigger)) {
    lastTrigger.focus({ preventScroll: true });
  }
  lastTrigger = null;
}

export function openAppPeek(
  request: PeekRequest,
  locale: Locale,
  triggerEl: HTMLElement | null,
): void {
  mountRoot = document.getElementById('rd-peek-root');
  if (!mountRoot) {
    return;
  }
  currentLocale = locale;
  lastTrigger = triggerEl;
  renderModal(request);
}
