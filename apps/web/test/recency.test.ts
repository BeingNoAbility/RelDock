import type { AppEntity } from '@reldock/schema';
import { describe, expect, it } from 'vitest';
import { resolvePeekModel } from '../src/lib/peek-client';
import {
  formatRecentTag,
  getReleaseAgeDays,
  hydrateCardRecency,
  RECENT_MAX_DAYS,
} from '../src/lib/recency';

const NOW_ISO = '2026-12-29T12:00:00Z';
const NOW_MS = Date.parse(NOW_ISO);

class MockClassList {
  private readonly tokens = new Set<string>();
  constructor(initial: string[] = []) {
    for (const token of initial) this.tokens.add(token);
  }
  add(name: string): void {
    this.tokens.add(name);
  }
  remove(name: string): void {
    this.tokens.delete(name);
  }
  contains(name: string): boolean {
    return this.tokens.has(name);
  }
}

function createMockCard(publishedAt: string, withLabel = true) {
  const attrs = new Map<string, string>();
  const label = {
    textContent: '',
    classList: new MockClassList(['rd-recent-label', 'rd-hidden']),
    setAttribute: (name: string, value: string) => attrs.set(name, value),
    removeAttribute: (name: string) => attrs.delete(name),
    getAttribute: (name: string) => attrs.get(name) ?? null,
  };
  const card = {
    dataset: { publishedAt } as Record<string, string>,
    querySelector: (selector: string) =>
      withLabel && selector === '[data-recent-label]' ? label : null,
  };
  return { card: card as unknown as HTMLElement, label };
}

const SAMPLE_APP: AppEntity = {
  schemaVersion: 1,
  id: 'localsend',
  repo: 'localsend/localsend',
  repoDatabaseId: 578822531,
  ownerId: 120677616,
  name: 'LocalSend',
  categories: ['file-transfer'],
  i18n: { zh: '局域网文件互传', en: 'Local Wi-Fi file sharing' },
  license: { spdxId: 'Apache-2.0', osiApproved: true },
  iconPath: 'icons/localsend.webp',
  platforms: ['windows'],
  ecosystems: {},
  notes: {},
  release: {
    tag: 'v1.19.1',
    publishedAt: '2026-12-27T10:00:00Z',
    htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1',
    prerelease: false,
  },
  assets: [],
  assetGroups: [],
  trust: {
    tier: 'C',
    label: 'direct-from-source',
    repoPinned: true,
    hasDigest: false,
    immutableRelease: false,
    hasAttestation: false,
    flathubVerified: false,
    fdroidListed: false,
    crossRegistry: [],
    frozen: false,
    freezeReasons: [],
  },
  syncedAt: NOW_ISO,
};

describe('getReleaseAgeDays', () => {
  it('computes exact age days for 0, 1, 3, 7, and 8 days ago', () => {
    expect(RECENT_MAX_DAYS).toBe(7);
    expect(getReleaseAgeDays('2026-12-29T12:00:00Z', NOW_MS)).toBe(0);
    expect(getReleaseAgeDays('2026-12-28T12:00:01Z', NOW_MS)).toBe(0);
    expect(getReleaseAgeDays('2026-12-28T12:00:00Z', NOW_MS)).toBe(1);
    expect(getReleaseAgeDays('2026-12-26T09:30:00Z', NOW_MS)).toBe(3);
    expect(getReleaseAgeDays('2026-12-22T12:00:00Z', NOW_MS)).toBe(7);
    expect(getReleaseAgeDays('2026-12-21T11:59:59Z', NOW_MS)).toBe(8);
  });

  it('handles timezone offsets accurately', () => {
    // 2026-12-28T20:00:00+08:00 === 2026-12-28T12:00:00Z -> exactly 1 day before NOW_MS
    expect(getReleaseAgeDays('2026-12-28T20:00:00+08:00', NOW_MS)).toBe(1);
    // 2026-12-29T07:00:00-05:00 === 2026-12-29T12:00:00Z -> 0 days
    expect(getReleaseAgeDays('2026-12-29T07:00:00-05:00', NOW_MS)).toBe(0);
  });

  it('treats minor future clock skew (<24h) as 0 and rejects >=24h ahead or invalid dates', () => {
    expect(getReleaseAgeDays('2026-12-29T14:00:00Z', NOW_MS)).toBe(0);
    expect(getReleaseAgeDays('2026-12-30T11:59:59Z', NOW_MS)).toBe(0);
    expect(getReleaseAgeDays('2026-12-30T12:00:00Z', NOW_MS)).toBeNull();
    expect(getReleaseAgeDays('2026-12-31T00:00:00Z', NOW_MS)).toBeNull();
    expect(getReleaseAgeDays('', NOW_MS)).toBeNull();
    expect(getReleaseAgeDays('   ', NOW_MS)).toBeNull();
    expect(getReleaseAgeDays('not-a-date', NOW_MS)).toBeNull();
    expect(getReleaseAgeDays('2026-12-29T12:00:00Z', Number.NaN)).toBeNull();
  });
});

describe('formatRecentTag', () => {
  it('formats zh and en labels for 0..7 days and returns null beyond 7 days', () => {
    expect(formatRecentTag('2026-12-29T08:00:00Z', 'zh', NOW_MS)).toEqual({
      text: '· 今天',
      days: 0,
      dateTitle: '2026-12-29',
    });
    expect(formatRecentTag('2026-12-29T08:00:00Z', 'en', NOW_MS)).toEqual({
      text: '· today',
      days: 0,
      dateTitle: '2026-12-29',
    });
    expect(formatRecentTag('2026-12-28T10:00:00Z', 'zh', NOW_MS)).toEqual({
      text: '· 1天前',
      days: 1,
      dateTitle: '2026-12-28',
    });
    expect(formatRecentTag('2026-12-26T10:00:00Z', 'en', NOW_MS)).toEqual({
      text: '· 3d ago',
      days: 3,
      dateTitle: '2026-12-26',
    });
    expect(formatRecentTag('2026-12-22T12:00:00Z', 'zh', NOW_MS)).toEqual({
      text: '· 7天前',
      days: 7,
      dateTitle: '2026-12-22',
    });
    expect(formatRecentTag('2026-12-22T12:00:00Z', 'en', NOW_MS)).toEqual({
      text: '· 7d ago',
      days: 7,
      dateTitle: '2026-12-22',
    });
    expect(formatRecentTag('2026-12-21T11:59:59Z', 'zh', NOW_MS)).toBeNull();
    expect(formatRecentTag('2026-12-30T12:00:00Z', 'en', NOW_MS)).toBeNull();
    expect(formatRecentTag('invalid', 'zh', NOW_MS)).toBeNull();
  });
});

describe('hydrateCardRecency', () => {
  it('sets dataset.recent, populates labels and titles, toggles .rd-hidden, and counts recent cards', () => {
    const today = createMockCard('2026-12-29T06:00:00Z');
    const threeDays = createMockCard('2026-12-26T06:00:00Z');
    const sevenDays = createMockCard('2026-12-22T12:00:00Z');
    const eightDays = createMockCard('2026-12-21T11:00:00Z');
    const invalid = createMockCard('bad-date');
    const noLabel = createMockCard('2026-12-28T00:00:00Z', false);

    const count = hydrateCardRecency(
      [today.card, threeDays.card, sevenDays.card, eightDays.card, invalid.card, noLabel.card],
      'zh',
      NOW_MS,
    );

    expect(count).toBe(4);
    expect(today.card.dataset.recent).toBe('1');
    expect(today.label.textContent).toBe('· 今天');
    expect(today.label.getAttribute('title')).toBe('2026-12-29');
    expect(today.label.classList.contains('rd-hidden')).toBe(false);

    expect(threeDays.card.dataset.recent).toBe('1');
    expect(threeDays.label.textContent).toBe('· 3天前');
    expect(threeDays.label.getAttribute('title')).toBe('2026-12-26');

    expect(sevenDays.card.dataset.recent).toBe('1');
    expect(sevenDays.label.textContent).toBe('· 7天前');

    expect(eightDays.card.dataset.recent).toBe('0');
    expect(eightDays.label.textContent).toBe('');
    expect(eightDays.label.getAttribute('title')).toBeNull();
    expect(eightDays.label.classList.contains('rd-hidden')).toBe(true);

    expect(invalid.card.dataset.recent).toBe('0');
    expect(noLabel.card.dataset.recent).toBe('1');

    // Re-hydrating 10 days later resets previously hydrated cards cleanly.
    const laterCount = hydrateCardRecency([today.card], 'en', NOW_MS + 10 * 86_400_000);
    expect(laterCount).toBe(0);
    expect(today.card.dataset.recent).toBe('0');
    expect(today.label.textContent).toBe('');
    expect(today.label.getAttribute('title')).toBeNull();
    expect(today.label.classList.contains('rd-hidden')).toBe(true);
  });
});

describe('resolvePeekModel recency integration', () => {
  it('fills recentLabel and recentDateTitle within 7 days and nulls when stale', () => {
    const freshZh = resolvePeekModel(SAMPLE_APP, 'windows-x64', 'zh', '/RelDock/', NOW_MS);
    expect(freshZh.recentLabel).toBe('· 2天前');
    expect(freshZh.recentDateTitle).toBe('2026-12-27');

    const freshEn = resolvePeekModel(SAMPLE_APP, 'windows-x64', 'en', '/RelDock/', NOW_MS);
    expect(freshEn.recentLabel).toBe('· 2d ago');
    expect(freshEn.recentDateTitle).toBe('2026-12-27');

    const stale = resolvePeekModel(
      SAMPLE_APP,
      'windows-x64',
      'zh',
      '/RelDock/',
      NOW_MS + 10 * 86_400_000,
    );
    expect(stale.recentLabel).toBeNull();
    expect(stale.recentDateTitle).toBeNull();
  });
});
