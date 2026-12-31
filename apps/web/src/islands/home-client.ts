import type { Locale } from '../i18n';
import { formatSimilarMatch } from '../i18n/search';
import { bindSaveButtons } from '../lib/dom-actions';
import { matchApp, type SearchableApp } from '../lib/fuzzy-search';
import { buildSubmissionIssueUrl, extractGithubRepoFromQuery } from '../lib/github-funnel';
import { hydrateCardRecency } from '../lib/recency';
import { getActiveTarget, STATE_CHANGE_EVENT } from '../lib/storage';

interface FilterState {
  query: string;
  category: string;
  onlyCurrentDevice: boolean;
  onlyRecent: boolean;
}

interface CardEntry {
  el: HTMLElement;
  index: number;
  categories: string[];
  targets: string[];
  searchable: SearchableApp;
  reasonEl: HTMLElement | null;
}

interface HomeContext {
  entries: readonly CardEntry[];
  initialCards: readonly HTMLElement[];
  grid: HTMLElement | null;
  knownRepos: ReadonlySet<string>;
  locale: Locale;
}

function buildCardEntries(cards: NodeListOf<HTMLElement>): CardEntry[] {
  return Array.from(cards, (el, index) => {
    el.dataset.initialOrder = String(index);
    const rawAlts = el.dataset.alts ?? '';
    return {
      el,
      index,
      categories: (el.dataset.categories ?? '').split(' ').filter(Boolean),
      targets: (el.dataset.targets ?? '').split(' ').filter(Boolean),
      searchable: {
        name: el.dataset.name ?? '',
        id: el.dataset.appId ?? el.dataset.appCard ?? '',
        repo: el.dataset.repo ?? '',
        desc: el.dataset.desc ?? '',
        alternativesTo: rawAlts ? rawAlts.split('|').filter(Boolean) : [],
      },
      reasonEl: el.querySelector<HTMLElement>('[data-match-reason]'),
    };
  });
}

function updateFunnelCard(query: string, knownRepos: ReadonlySet<string>): boolean {
  const funnel = document.getElementById('rd-funnel');
  const desc = document.getElementById('rd-funnel-desc');
  const link = document.getElementById('rd-funnel-link') as HTMLAnchorElement | null;
  if (!funnel || !desc || !link) return false;

  const repo = extractGithubRepoFromQuery(query);
  if (!repo || knownRepos.has(repo.toLowerCase())) {
    funnel.classList.add('rd-hidden');
    return false;
  }

  desc.textContent = (funnel.dataset.descTemplate ?? '{repo}').replace('{repo}', repo);
  link.href = buildSubmissionIssueUrl(repo, funnel.dataset.projectRepo ?? 'beingnoability/reldock');
  funnel.classList.remove('rd-hidden');
  return true;
}

function passesFacetFilters(entry: CardEntry, state: FilterState, activeTarget: string): boolean {
  if (state.category !== 'all' && !entry.categories.includes(state.category)) return false;
  if (state.onlyCurrentDevice && !entry.targets.includes(activeTarget)) return false;
  return !state.onlyRecent || entry.el.dataset.recent === '1';
}

function setMatchReason(entry: CardEntry, alt: string | null, locale: Locale): void {
  if (!entry.reasonEl) return;
  entry.reasonEl.textContent = alt ? formatSimilarMatch(locale, alt) : '';
  entry.reasonEl.classList.toggle('rd-hidden', !alt);
}

function syncGridOrder(grid: HTMLElement | null, ordered: readonly HTMLElement[]): void {
  if (!grid) return;
  let same = grid.children.length === ordered.length;
  for (let i = 0; same && i < ordered.length; i += 1) {
    if (grid.children[i] !== ordered[i]) same = false;
  }
  if (same) return;

  const frag = document.createDocumentFragment();
  for (const el of ordered) frag.appendChild(el);
  grid.appendChild(frag);
}

function updateSummaryUi(visible: number, total: number, query: string, knownRepos: ReadonlySet<string>): void {
  const countEl = document.getElementById('rd-count-label');
  if (countEl) {
    const tpl = countEl.dataset.template ?? '{visible} / {total}';
    countEl.textContent = tpl.replace('{visible}', String(visible)).replace('{total}', String(total));
  }
  const funnelShown = updateFunnelCard(query, knownRepos);
  document.getElementById('rd-empty-state')?.classList.toggle('rd-hidden', visible > 0 || funnelShown);
}

function applyFilters(ctx: HomeContext, state: FilterState): void {
  const trimmed = state.query.trim();
  const activeTarget = getActiveTarget();
  const visibleEntries: Array<{ entry: CardEntry; score: number }> = [];
  const hiddenCards: HTMLElement[] = [];

  for (const entry of ctx.entries) {
    const facetOk = passesFacetFilters(entry, state, activeTarget);
    const search = facetOk && trimmed ? matchApp(entry.searchable, trimmed) : null;
    const show = facetOk && (!search || search.matched);
    entry.el.classList.toggle('rd-hidden', !show);
    setMatchReason(entry, show && search ? search.matchedAlternative : null, ctx.locale);
    if (show) visibleEntries.push({ entry, score: search?.score ?? 0 });
    else hiddenCards.push(entry.el);
  }

  if (trimmed) {
    visibleEntries.sort((a, b) => b.score - a.score || a.entry.index - b.entry.index);
    syncGridOrder(ctx.grid, [...visibleEntries.map((v) => v.entry.el), ...hiddenCards]);
  } else {
    syncGridOrder(ctx.grid, ctx.initialCards);
  }
  updateSummaryUi(visibleEntries.length, ctx.entries.length, state.query, ctx.knownRepos);
}

function isPlainPrimaryClick(event: MouseEvent): boolean {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function bindPeekTriggers(locale: Locale): void {
  if (!document.getElementById('rd-peek-root')) return;
  document.addEventListener('click', (event) => {
    if (!isPlainPrimaryClick(event) || !(event.target instanceof Element)) return;
    const trigger = event.target.closest<HTMLAnchorElement>('a[data-peek-app]');
    const appId = trigger?.dataset.peekApp;
    const detailUrl = trigger?.getAttribute('href');
    if (!trigger || !appId || !detailUrl) return;
    event.preventDefault();
    const initialName = trigger.dataset.appName;
    void import('./peek-mount').then((mod) => {
      mod.openAppPeek({ id: appId, detailUrl, initialName }, locale, trigger);
    });
  });
}

function bindHomeControls(state: FilterState, refresh: () => void): void {
  const searchInput = document.getElementById('rd-search') as HTMLInputElement | null;
  const deviceCheckbox = document.getElementById('rd-only-device') as HTMLInputElement | null;
  const recentCheckbox = document.getElementById('rd-only-recent') as HTMLInputElement | null;
  state.query = searchInput?.value ?? '';
  state.onlyCurrentDevice = deviceCheckbox?.checked ?? false;
  state.onlyRecent = recentCheckbox?.checked ?? false;

  searchInput?.addEventListener('input', () => { state.query = searchInput.value; refresh(); });
  deviceCheckbox?.addEventListener('change', () => { state.onlyCurrentDevice = deviceCheckbox.checked; refresh(); });
  recentCheckbox?.addEventListener('change', () => { state.onlyRecent = recentCheckbox.checked; refresh(); });

  const catButtons = document.querySelectorAll<HTMLButtonElement>('[data-cat-btn]');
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
}

function initHome(): void {
  const locale: Locale = document.getElementById('rd-peek-root')?.dataset.locale === 'en' ? 'en' : 'zh';
  bindSaveButtons();
  bindPeekTriggers(locale);

  const cards = document.querySelectorAll<HTMLElement>('[data-app-card]');
  hydrateCardRecency(cards, locale);
  const entries = buildCardEntries(cards);
  const ctx: HomeContext = {
    entries,
    initialCards: entries.map((e) => e.el),
    grid: document.getElementById('rd-catalog-grid'),
    knownRepos: new Set(entries.map((e) => e.searchable.repo ?? '').filter(Boolean)),
    locale,
  };
  const state: FilterState = { query: '', category: 'all', onlyCurrentDevice: false, onlyRecent: false };
  const refresh = () => applyFilters(ctx, state);
  bindHomeControls(state, refresh);
  window.addEventListener(STATE_CHANGE_EVENT, refresh);
  refresh();
}

initHome();
