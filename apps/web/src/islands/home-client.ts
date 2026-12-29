import type { Locale } from '../i18n';
import { bindSaveButtons } from '../lib/dom-actions';
import { buildSubmissionIssueUrl, extractGithubRepoFromQuery } from '../lib/github-funnel';
import { hydrateCardRecency } from '../lib/recency';
import { getActiveTarget, STATE_CHANGE_EVENT } from '../lib/storage';

interface FilterState {
  query: string;
  category: string;
  onlyCurrentDevice: boolean;
  onlyRecent: boolean;
}

function getKnownRepos(cards: NodeListOf<HTMLElement>): Set<string> {
  const repos = new Set<string>();
  for (const card of cards) {
    if (card.dataset.repo) {
      repos.add(card.dataset.repo.toLowerCase());
    }
  }
  return repos;
}

function updateFunnelCard(query: string, knownRepos: ReadonlySet<string>): boolean {
  const funnel = document.getElementById('rd-funnel');
  const desc = document.getElementById('rd-funnel-desc');
  const link = document.getElementById('rd-funnel-link') as HTMLAnchorElement | null;
  if (!funnel || !desc || !link) {
    return false;
  }

  const repo = extractGithubRepoFromQuery(query);
  if (!repo || knownRepos.has(repo.toLowerCase())) {
    funnel.classList.add('rd-hidden');
    return false;
  }

  const projectRepo = funnel.dataset.projectRepo ?? 'beingnoability/reldock';
  const descTpl = funnel.dataset.descTemplate ?? '{repo}';
  desc.textContent = descTpl.replace('{repo}', repo);
  link.href = buildSubmissionIssueUrl(repo, projectRepo);
  funnel.classList.remove('rd-hidden');
  return true;
}

function matchesCard(
  card: HTMLElement,
  state: FilterState,
  normalizedQuery: string,
  activeTarget: string,
): boolean {
  const cats = (card.dataset.categories ?? '').split(' ');
  const targets = (card.dataset.targets ?? '').split(' ');
  const haystack = card.dataset.search ?? '';
  if (state.category !== 'all' && !cats.includes(state.category)) {
    return false;
  }
  if (state.onlyCurrentDevice && !targets.includes(activeTarget)) {
    return false;
  }
  if (state.onlyRecent && card.dataset.recent !== '1') {
    return false;
  }
  return !normalizedQuery || haystack.includes(normalizedQuery);
}

function applyFilters(
  cards: NodeListOf<HTMLElement>,
  state: FilterState,
  knownRepos: ReadonlySet<string>,
): void {
  const normalizedQuery = state.query.trim().toLowerCase();
  const activeTarget = getActiveTarget();
  let visible = 0;

  for (const card of cards) {
    const show = matchesCard(card, state, normalizedQuery, activeTarget);
    card.classList.toggle('rd-hidden', !show);
    if (show) {
      visible += 1;
    }
  }

  const countEl = document.getElementById('rd-count-label');
  if (countEl) {
    const tpl = countEl.dataset.template ?? '{visible} / {total}';
    countEl.textContent = tpl
      .replace('{visible}', String(visible))
      .replace('{total}', String(cards.length));
  }

  const funnelShown = updateFunnelCard(state.query, knownRepos);
  const emptyEl = document.getElementById('rd-empty-state');
  emptyEl?.classList.toggle('rd-hidden', visible > 0 || funnelShown);
}

function isPlainPrimaryClick(event: MouseEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

function bindPeekTriggers(): void {
  const peekRoot = document.getElementById('rd-peek-root');
  if (!peekRoot) {
    return;
  }
  const locale: Locale = peekRoot.dataset.locale === 'en' ? 'en' : 'zh';
  document.addEventListener('click', (event) => {
    if (!isPlainPrimaryClick(event) || !(event.target instanceof Element)) {
      return;
    }
    const trigger = event.target.closest<HTMLAnchorElement>('a[data-peek-app]');
    const appId = trigger?.dataset.peekApp;
    const detailUrl = trigger?.getAttribute('href');
    if (!trigger || !appId || !detailUrl) {
      return;
    }
    event.preventDefault();
    const initialName = trigger.dataset.appName;
    void import('./peek-mount').then((mod) => {
      mod.openAppPeek({ id: appId, detailUrl, initialName }, locale, trigger);
    });
  });
}

function initHome(): void {
  bindSaveButtons();
  bindPeekTriggers();
  const cards = document.querySelectorAll<HTMLElement>('[data-app-card]');
  const locale: Locale =
    document.getElementById('rd-peek-root')?.dataset.locale === 'en' ? 'en' : 'zh';
  hydrateCardRecency(cards, locale);
  const knownRepos = getKnownRepos(cards);
  const state: FilterState = {
    query: '',
    category: 'all',
    onlyCurrentDevice: false,
    onlyRecent: false,
  };

  const searchInput = document.getElementById('rd-search') as HTMLInputElement | null;
  const deviceCheckbox = document.getElementById('rd-only-device') as HTMLInputElement | null;
  const recentCheckbox = document.getElementById('rd-only-recent') as HTMLInputElement | null;
  const catButtons = document.querySelectorAll<HTMLButtonElement>('[data-cat-btn]');
  const refresh = () => applyFilters(cards, state, knownRepos);

  searchInput?.addEventListener('input', () => {
    state.query = searchInput.value;
    refresh();
  });
  deviceCheckbox?.addEventListener('change', () => {
    state.onlyCurrentDevice = deviceCheckbox.checked;
    refresh();
  });
  recentCheckbox?.addEventListener('change', () => {
    state.onlyRecent = recentCheckbox.checked;
    refresh();
  });

  for (const btn of catButtons) {
    btn.addEventListener('click', () => {
      state.category = btn.dataset.catBtn ?? 'all';
      for (const other of catButtons) {
        const active = other === btn;
        other.classList.toggle('rd-pill-active', active);
        other.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      refresh();
    });
  }

  window.addEventListener(STATE_CHANGE_EVENT, refresh);
  refresh();
}

initHome();
