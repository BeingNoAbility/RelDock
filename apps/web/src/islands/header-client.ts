import { countAvailableUpdates, fetchLatestVersions } from '../lib/client-runtime';
import {
  confirmTarget,
  getClientBasePath,
  getInstalledApps,
  isTargetConfirmed,
  setActiveMode,
  setActiveTarget,
  STATE_CHANGE_EVENT,
} from '../lib/storage';
import { isDeviceTarget } from '../lib/targets';

function bindDeviceSwitcher(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-target-btn]');
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const value = btn.dataset.targetBtn ?? '';
      if (isDeviceTarget(value)) {
        setActiveTarget(value);
      }
    });
  }

  const banner = document.getElementById('rd-device-confirm');
  const confirmBtn = document.getElementById('rd-device-confirm-btn');
  const syncBanner = () => {
    if (!banner) {
      return;
    }
    banner.classList.toggle('rd-hidden', isTargetConfirmed());
  };
  syncBanner();
  confirmBtn?.addEventListener('click', () => {
    confirmTarget();
    syncBanner();
  });
  window.addEventListener(STATE_CHANGE_EVENT, syncBanner);
}

function bindModeSwitch(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-mode-btn]');
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.modeBtn === 'pro' ? 'pro' : 'simple';
      setActiveMode(mode);
    });
  }
}

async function refreshUpdatesBadge(): Promise<void> {
  const badge = document.getElementById('rd-nav-updates-badge');
  if (!badge) {
    return;
  }
  const installed = getInstalledApps();
  const savedCount = Object.keys(installed).length;
  if (savedCount === 0) {
    badge.classList.add('rd-hidden');
    badge.textContent = '';
    return;
  }
  try {
    const latest = await fetchLatestVersions(getClientBasePath());
    const updates = countAvailableUpdates(installed, latest);
    if (updates > 0) {
      badge.textContent = String(updates);
      badge.classList.remove('rd-hidden');
    } else {
      badge.classList.add('rd-hidden');
      badge.textContent = '';
    }
  } catch {
    badge.classList.add('rd-hidden');
  }
}

function initHeader(): void {
  bindDeviceSwitcher();
  bindModeSwitch();
  void refreshUpdatesBadge();
  window.addEventListener(STATE_CHANGE_EVENT, () => {
    void refreshUpdatesBadge();
  });
}

initHeader();
