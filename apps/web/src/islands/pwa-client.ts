import { getClientBasePath, getClientStoragePrefix } from '../lib/storage';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface SafariNavigator extends Navigator {
  standalone?: boolean;
}

const IOS_OTHER_BROWSER_RE = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|MicroMessenger|GSA/i;

export function normalizeClientBase(rawBase: string): string {
  const trimmed = rawBase.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const inner = trimmed.replace(/^\/+|\/+$/g, '');
  return inner ? `/${inner}/` : '/';
}

export function buildSwRegistrationUrl(rawBase: string): string {
  return `${normalizeClientBase(rawBase)}sw.js`;
}

export function buildSwScope(rawBase: string): string {
  return normalizeClientBase(rawBase);
}

export function buildIosDismissedKey(storagePrefix: string): string {
  const clean = storagePrefix.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'reldock';
  return `${clean}:pwa-ios-dismissed`;
}

export function isIosSafariUserAgent(ua: string, maxTouchPoints = 0): boolean {
  if (!ua) {
    return false;
  }
  const isIosDevice = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOsDesktop = /Macintosh/i.test(ua) && maxTouchPoints > 1;
  if (!isIosDevice && !isIpadOsDesktop) {
    return false;
  }
  if (IOS_OTHER_BROWSER_RE.test(ua)) {
    return false;
  }
  return /AppleWebKit/i.test(ua) && /Version\//i.test(ua) && /Safari\//i.test(ua);
}

export function isStandaloneDisplayMode(
  matchMediaFn?: (query: string) => { matches: boolean },
  navStandalone?: boolean,
): boolean {
  if (navStandalone === true) {
    return true;
  }
  try {
    return matchMediaFn?.('(display-mode: standalone)').matches === true;
  } catch {
    return false;
  }
}

function readIosDismissed(storagePrefix: string): boolean {
  try {
    return window.localStorage.getItem(buildIosDismissedKey(storagePrefix)) === '1';
  } catch {
    return false;
  }
}

function saveIosDismissed(storagePrefix: string): void {
  try {
    window.localStorage.setItem(buildIosDismissedKey(storagePrefix), '1');
  } catch {
    // Ignore quota or private-mode restrictions.
  }
}

function registerServiceWorker(base: string): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  const scriptUrl = buildSwRegistrationUrl(base);
  const scope = buildSwScope(base);
  const register = () => {
    void navigator.serviceWorker.register(scriptUrl, { scope }).catch(() => undefined);
  };
  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}

async function triggerDeferredPrompt(
  promptEvent: BeforeInstallPromptEvent,
  installBtn: HTMLElement,
): Promise<void> {
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      installBtn.classList.add('rd-hidden');
    }
  } catch {
    // Ignore cancelled or already-consumed install prompts.
  }
}

function bindInstallControls(storagePrefix: string): void {
  const installBtn = document.getElementById('rd-pwa-install-btn');
  if (!installBtn) {
    return;
  }
  const nav = navigator as SafariNavigator;
  const standalone = isStandaloneDisplayMode(
    typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : undefined,
    nav.standalone,
  );
  if (standalone) {
    return;
  }

  const iosHint = document.getElementById('rd-pwa-ios-hint');
  const iosDismiss = document.getElementById('rd-pwa-ios-dismiss');
  const iosSafari = isIosSafariUserAgent(nav.userAgent || '', nav.maxTouchPoints || 0);
  let deferredPrompt: BeforeInstallPromptEvent | null = null;

  if (iosSafari && !readIosDismissed(storagePrefix)) {
    installBtn.classList.remove('rd-hidden');
    installBtn.setAttribute('aria-expanded', 'false');
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    installBtn.classList.remove('rd-hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installBtn.classList.add('rd-hidden');
    iosHint?.classList.add('rd-hidden');
  });

  installBtn.addEventListener('click', () => {
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      void triggerDeferredPrompt(promptEvent, installBtn);
      return;
    }
    if (iosSafari && iosHint) {
      const hidden = iosHint.classList.toggle('rd-hidden');
      installBtn.setAttribute('aria-expanded', hidden ? 'false' : 'true');
    }
  });

  iosDismiss?.addEventListener('click', () => {
    iosHint?.classList.add('rd-hidden');
    installBtn.setAttribute('aria-expanded', 'false');
    saveIosDismissed(storagePrefix);
  });
}

export function initPwaClient(): void {
  const base = getClientBasePath();
  const storagePrefix = getClientStoragePrefix();
  registerServiceWorker(base);
  bindInstallControls(storagePrefix);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  initPwaClient();
}
