import type { Locale } from '../i18n';

export const RECENT_MAX_DAYS = 7;

const MS_PER_DAY = 86_400_000;

export interface RecentTag {
  text: string;
  days: number;
  dateTitle: string;
}

export function getReleaseAgeDays(publishedAt: string, nowMs = Date.now()): number | null {
  const trimmed = publishedAt.trim();
  if (!trimmed) {
    return null;
  }
  const publishedMs = Date.parse(trimmed);
  if (!Number.isFinite(publishedMs) || !Number.isFinite(nowMs)) {
    return null;
  }
  const diffMs = nowMs - publishedMs;
  if (diffMs <= -MS_PER_DAY) {
    return null;
  }
  if (diffMs < 0) {
    return 0;
  }
  return Math.floor(diffMs / MS_PER_DAY);
}

export function formatRecentTag(
  publishedAt: string,
  locale: Locale,
  nowMs = Date.now(),
): RecentTag | null {
  const days = getReleaseAgeDays(publishedAt, nowMs);
  if (days === null || days > RECENT_MAX_DAYS) {
    return null;
  }
  const publishedMs = Date.parse(publishedAt.trim());
  const dateTitle = new Date(publishedMs).toISOString().slice(0, 10);
  const text =
    days === 0
      ? locale === 'en'
        ? '· today'
        : '· 今天'
      : locale === 'en'
        ? `· ${days}d ago`
        : `· ${days}天前`;
  return { text, days, dateTitle };
}

export function hydrateCardRecency(
  cards: Iterable<HTMLElement>,
  locale: Locale,
  nowMs = Date.now(),
): number {
  let recentCount = 0;
  for (const card of cards) {
    const publishedAt = card.dataset.publishedAt ?? '';
    const tag = formatRecentTag(publishedAt, locale, nowMs);
    const labelEl = card.querySelector<HTMLElement>('[data-recent-label]');
    if (tag) {
      card.dataset.recent = '1';
      recentCount += 1;
      if (labelEl) {
        labelEl.textContent = tag.text;
        labelEl.setAttribute('title', tag.dateTitle);
        labelEl.classList.remove('rd-hidden');
      }
    } else {
      card.dataset.recent = '0';
      if (labelEl) {
        labelEl.textContent = '';
        labelEl.removeAttribute('title');
        labelEl.classList.add('rd-hidden');
      }
    }
  }
  return recentCount;
}
