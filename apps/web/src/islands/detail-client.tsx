import { render } from 'preact';
import type { Locale } from '../i18n';
import type { MirrorAssetOption } from '../lib/detail-view';
import { bindCopyButtons, bindSaveButtons } from '../lib/dom-actions';
import { ByoMirrorPanel } from './ByoMirrorPanel';

function bindLocalTechToggle(): void {
  const container = document.getElementById('rd-app-detail');
  const toggleBtn = document.getElementById('rd-local-tech-btn');
  if (!container || !toggleBtn) {
    return;
  }

  toggleBtn.addEventListener('click', () => {
    const isOpen = container.dataset.localTech === 'open';
    if (isOpen) {
      delete container.dataset.localTech;
    } else {
      container.dataset.localTech = 'open';
    }
    const nextOpen = !isOpen;
    toggleBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    toggleBtn.textContent = nextOpen
      ? (toggleBtn.dataset.hideLabel ?? 'Hide technical details')
      : (toggleBtn.dataset.showLabel ?? 'View technical details');
  });
}

function mountByoMirror(): void {
  const root = document.getElementById('rd-byo-mirror-root');
  const raw = root?.dataset.payload;
  if (!root || !raw) {
    return;
  }
  try {
    const parsed = JSON.parse(raw) as {
      locale: Locale;
      assetsByTarget: Record<string, MirrorAssetOption>;
    };
    render(
      <ByoMirrorPanel locale={parsed.locale} assetsByTarget={parsed.assetsByTarget} />,
      root,
    );
  } catch {
    // Ignore malformed payload.
  }
}

function initDetail(): void {
  bindSaveButtons();
  bindCopyButtons();
  bindLocalTechToggle();
  mountByoMirror();
}

initDetail();
