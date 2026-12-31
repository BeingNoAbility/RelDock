import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getMessages, type Locale } from '../i18n';
import { formatSimilarMatch } from '../i18n/search';
import { matchQuickAddApps, type QuickAddMatch, type StackCatalogApp } from '../lib/stack-catalog';

const INPUT_ID = 'rd-quick-add';
const LISTBOX_ID = 'rd-quick-add-listbox';
const MAX_RESULTS = 6;

export interface QuickAddSearchProps {
  locale: Locale;
  unsavedApps: readonly StackCatalogApp[];
  onAdd: (id: string) => void;
}

interface ResultsProps {
  locale: Locale;
  matches: readonly QuickAddMatch[];
  allSaved: boolean;
  safeIndex: number;
  onHover: (idx: number) => void;
  onSelect: (app: StackCatalogApp) => void;
}

function ResultsList({ locale, matches, allSaved, safeIndex, onHover, onSelect }: ResultsProps) {
  const t = getMessages(locale).stack;
  if (matches.length === 0) {
    return (
      <div id={LISTBOX_ID} role="listbox" aria-label={t.quickAddResultsLabel} class="mt-3 border-t border-[var(--color-border)] pt-3 text-xs text-[var(--color-muted)]">
        {allSaved ? t.quickAddAllSaved : t.quickAddNoMatch}
      </div>
    );
  }
  return (
    <div class="mt-3 border-t border-[var(--color-border)] pt-2">
      <ul id={LISTBOX_ID} role="listbox" aria-label={t.quickAddResultsLabel} class="m-0 list-none space-y-1 p-0">
        {matches.map(({ app, matchedAlternative }, idx) => (
          <li
            key={app.id}
            id={`rd-quick-add-opt-${app.id}`}
            role="option"
            aria-selected={idx === safeIndex ? 'true' : 'false'}
            onMouseEnter={() => onHover(idx)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSelect(app)}
            class={`flex cursor-pointer items-center justify-between gap-3 rounded-[10px] px-2.5 py-2 transition-colors ${idx === safeIndex ? 'rd-qa-option-active' : 'hover:bg-[var(--color-canvas)]'}`}
          >
            <div class="flex min-w-0 flex-1 items-center gap-2.5">
              <span class="rd-icon-tray-sm">
                <img src={app.iconUrl} alt="" width="24" height="24" loading="lazy" decoding="async" class="h-6 w-6 object-contain" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span class="truncate text-xs font-semibold text-[var(--color-ink)]">{app.name}</span>
                  <span class="rd-mono shrink-0 text-[11px] text-[var(--color-muted)]">{app.latestTag}</span>
                </div>
                <p class="m-0 truncate text-xs text-[var(--color-muted)]">{app.i18n[locale]}</p>
                {matchedAlternative && (
                  <p class="m-0 truncate text-[11px] text-[var(--color-muted)]">
                    {formatSimilarMatch(locale, matchedAlternative)}
                  </p>
                )}
              </div>
            </div>
            <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); onSelect(app); }} class="rd-btn-primary shrink-0 px-2.5 py-1 text-xs">
              {t.quickAddBtn}
            </button>
          </li>
        ))}
      </ul>
      <p class="mt-2 mb-0 px-2.5 text-[11px] text-[var(--color-muted)]">{t.quickAddHint}</p>
    </div>
  );
}

function handleSearchKey(
  e: KeyboardEvent,
  state: { query: string; isOpen: boolean; matches: readonly QuickAddMatch[]; safeIndex: number },
  actions: { clear: () => void; setIndex: (idx: number) => void; commit: (app: StackCatalogApp) => void },
): void {
  if (e.key === 'Escape' && state.query.length > 0) {
    e.preventDefault();
    actions.clear();
    return;
  }
  if (!state.isOpen || state.matches.length === 0) {
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    actions.setIndex((state.safeIndex + 1) % state.matches.length);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    actions.setIndex((state.safeIndex - 1 + state.matches.length) % state.matches.length);
  } else if (e.key === 'Enter' && state.safeIndex >= 0) {
    e.preventDefault();
    const chosen = state.matches[state.safeIndex];
    if (chosen) actions.commit(chosen.app);
  }
}

export function QuickAddSearch({ locale, unsavedApps, onAdd }: QuickAddSearchProps) {
  const t = getMessages(locale).stack;
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<number | null>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [lastAdded, setLastAdded] = useState<string | null>(null);

  useEffect(() => () => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); }, []);

  const isOpen = query.trim().length > 0;
  const matches = useMemo(() => matchQuickAddApps(unsavedApps, query, MAX_RESULTS), [unsavedApps, query]);
  const safeIndex = matches.length > 0 ? Math.min(activeIndex, matches.length - 1) : -1;
  const activeOptionId = isOpen && safeIndex >= 0 ? `rd-quick-add-opt-${matches[safeIndex]?.app.id ?? ''}` : undefined;
  const clear = () => { setQuery(''); setActiveIndex(0); };

  const commit = (app: StackCatalogApp) => {
    onAdd(app.id);
    clear();
    setLastAdded(app.name);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setLastAdded(null), 2200);
    inputRef.current?.focus();
  };

  return (
    <section class="rd-card p-4">
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label for={INPUT_ID} class="shrink-0 text-xs font-medium text-[var(--color-muted)]">{t.quickAddLabel}</label>
        <div class="relative flex flex-1 items-center">
          <input
            ref={inputRef}
            id={INPUT_ID}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isOpen ? 'true' : 'false'}
            aria-controls={isOpen ? LISTBOX_ID : undefined}
            aria-activedescendant={activeOptionId}
            autoComplete="off"
            value={query}
            onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setActiveIndex(0); }}
            onKeyDown={(e) => handleSearchKey(e, { query, isOpen, matches, safeIndex }, { clear, setIndex: setActiveIndex, commit })}
            placeholder={t.quickAddPlaceholder}
            class="w-full rounded-[10px] border border-[var(--color-border)] bg-[var(--color-canvas)] px-3 py-2 pr-8 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-brand)] focus:bg-[var(--color-surface)] focus:outline-none"
          />
          {query.length > 0 && (
            <button type="button" aria-label={t.quickAddClearLabel} onMouseDown={(e) => e.preventDefault()} onClick={() => { clear(); inputRef.current?.focus(); }} class="absolute right-2 rounded px-1 text-sm leading-none text-[var(--color-muted)] hover:text-[var(--color-ink)]">×</button>
          )}
        </div>
        {lastAdded && <span role="status" aria-live="polite" class="shrink-0 text-xs font-medium text-[var(--color-brand)]">{t.quickAddAdded(lastAdded)}</span>}
      </div>
      {isOpen && <ResultsList locale={locale} matches={matches} allSaved={unsavedApps.length === 0} safeIndex={safeIndex} onHover={setActiveIndex} onSelect={commit} />}
    </section>
  );
}
