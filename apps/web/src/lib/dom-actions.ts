import { copyToClipboard } from './client-runtime';
import { getInstalledApps, STATE_CHANGE_EVENT, toggleInstalledApp } from './storage';

export function syncSaveButtons(root: ParentNode = document): void {
  const installed = getInstalledApps();
  const buttons = root.querySelectorAll<HTMLButtonElement>('[data-save-btn]');
  for (const btn of buttons) {
    const id = btn.dataset.saveBtn;
    if (!id) {
      continue;
    }
    const isSaved = Boolean(installed[id]);
    btn.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
    btn.classList.toggle('rd-btn-saved', isSaved);
    btn.textContent = isSaved
      ? (btn.dataset.labelSaved ?? 'Saved')
      : (btn.dataset.labelSave ?? '+ Save');
  }
}

export function bindSaveButtons(root: ParentNode = document): void {
  syncSaveButtons(root);
  root.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const btn = target.closest<HTMLButtonElement>('[data-save-btn]');
    if (!btn) {
      return;
    }
    const id = btn.dataset.saveBtn;
    const tag = btn.dataset.appTag ?? '';
    if (!id) {
      return;
    }
    toggleInstalledApp(id, tag);
  });
  window.addEventListener(STATE_CHANGE_EVENT, () => syncSaveButtons(root));
}

export function bindCopyButtons(root: ParentNode = document): void {
  root.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const btn = target.closest<HTMLButtonElement>('[data-copy-text]');
    if (!btn) {
      return;
    }
    const text = btn.dataset.copyText;
    if (!text) {
      return;
    }
    const original = btn.dataset.copyLabel ?? btn.textContent ?? '';
    const copied = btn.dataset.copiedLabel ?? 'Copied';
    void copyToClipboard(text).then((ok) => {
      if (!ok) {
        return;
      }
      btn.textContent = copied;
      window.setTimeout(() => {
        btn.textContent = original;
      }, 1500);
    });
  });
}
