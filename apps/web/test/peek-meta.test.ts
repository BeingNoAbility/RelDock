import type { AppEntity } from '@reldock/schema';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppPeekMeta } from '../src/islands/AppPeekMeta';
import { resolvePeekModel, toSafeHttpsUrl } from '../src/lib/peek-client';

const SAMPLE_ENTITY: AppEntity = {
  schemaVersion: 1,
  id: 'aegis',
  repo: 'beemdevelopment/Aegis',
  repoDatabaseId: 65757761,
  ownerId: 47433933,
  name: 'Aegis Authenticator',
  categories: ['security-privacy'],
  i18n: {
    zh: '免费开源的安卓两步验证动态口令工具。',
    en: 'Encrypted, ad-free two-factor authentication app for Android.',
  },
  homepage: 'https://getaegis.app/',
  license: { spdxId: 'GPL-3.0', osiApproved: true },
  iconPath: 'icons/aegis.webp',
  platforms: ['android'],
  ecosystems: { fdroid: 'com.beemdevelopment.aegis' },
  notes: {},
  release: {
    tag: 'v3.4.3',
    publishedAt: '2026-09-06T10:31:12Z',
    htmlUrl: 'https://github.com/beemdevelopment/Aegis/releases/tag/v3.4.3',
    prerelease: false,
    summary: '  ## New features\n* Import support\n<img src=x onerror=alert(1)>  ',
  },
  assets: [],
  assetGroups: [],
  trust: {
    tier: 'B',
    label: 'provenance-verified',
    repoPinned: true,
    hasDigest: true,
    immutableRelease: false,
    hasAttestation: false,
    flathubVerified: false,
    fdroidListed: true,
    crossRegistry: [],
    frozen: false,
    freezeReasons: [],
  },
  syncedAt: '2026-12-29T10:00:55.756Z',
};

class MockNode {
  parentNode: MockElement | null = null;
  readonly childNodes: MockNode[] = [];

  get firstChild(): MockNode | null {
    return this.childNodes[0] ?? null;
  }

  get nextSibling(): MockNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get textContent(): string {
    return this.childNodes.map((child) => child.textContent).join('');
  }
}

class MockText extends MockNode {
  readonly nodeType = 3;
  data: string;

  constructor(text: string) {
    super();
    this.data = String(text);
  }

  override get textContent(): string {
    return this.data;
  }
}

class MockElement extends MockNode {
  readonly nodeType = 1;
  readonly tagName: string;
  readonly localName: string;
  readonly nodeName: string;
  readonly style: Record<string, string> = {};
  readonly attributes = new Map<string, string>();

  constructor(tag: string) {
    super();
    this.localName = tag.toLowerCase();
    this.tagName = tag.toUpperCase();
    this.nodeName = this.tagName;
  }

  get className(): string {
    return this.attributes.get('class') ?? '';
  }

  set className(value: string) {
    this.attributes.set('class', value);
  }

  insertBefore<T extends MockNode>(child: T, before: MockNode | null): T {
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    const idx = before ? this.childNodes.indexOf(before) : -1;
    if (idx >= 0) {
      this.childNodes.splice(idx, 0, child);
    } else {
      this.childNodes.push(child);
    }
    child.parentNode = this;
    return child;
  }

  appendChild<T extends MockNode>(child: T): T {
    return this.insertBefore(child, null);
  }

  removeChild<T extends MockNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  findAll(predicate: (el: MockElement) => boolean): MockElement[] {
    const matches: MockElement[] = [];
    for (const child of this.childNodes) {
      if (child instanceof MockElement) {
        if (predicate(child)) matches.push(child);
        matches.push(...child.findAll(predicate));
      }
    }
    return matches;
  }
}

function setupMockDocument(): MockElement {
  const root = new MockElement('div');
  const mockDocument = {
    createElement: (tag: string) => new MockElement(tag),
    createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    createTextNode: (text: string) => new MockText(text),
  };
  vi.stubGlobal('document', mockDocument);
  return root;
}

describe('toSafeHttpsUrl', () => {
  it('allows valid https URLs and trims surrounding whitespace', () => {
    expect(toSafeHttpsUrl('https://github.com/iina/iina')).toBe('https://github.com/iina/iina');
    expect(toSafeHttpsUrl('  https://getaegis.app/docs?v=1#top  ')).toBe(
      'https://getaegis.app/docs?v=1#top',
    );
  });

  it('rejects non-https schemes, credentials, control characters, empty and malformed inputs', () => {
    expect(toSafeHttpsUrl('http://example.com')).toBeNull();
    expect(toSafeHttpsUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeHttpsUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(toSafeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(toSafeHttpsUrl('ftp://example.com/file')).toBeNull();
    expect(toSafeHttpsUrl('https://user:pass@example.com/repo')).toBeNull();
    expect(toSafeHttpsUrl('https://user@example.com/repo')).toBeNull();
    expect(toSafeHttpsUrl('https://:pass@example.com/repo')).toBeNull();
    expect(toSafeHttpsUrl('https://example.com/\nfoo')).toBeNull();
    expect(toSafeHttpsUrl('//example.com/relative')).toBeNull();
    expect(toSafeHttpsUrl('not a url')).toBeNull();
    expect(toSafeHttpsUrl('')).toBeNull();
    expect(toSafeHttpsUrl('   ')).toBeNull();
    expect(toSafeHttpsUrl(null)).toBeNull();
    expect(toSafeHttpsUrl(undefined)).toBeNull();
  });
});

describe('resolvePeekModel metadata fields', () => {
  it('populates repoUrl, homepageUrl, releaseUrl, publishedDate, and trimmed releaseSummary', () => {
    const model = resolvePeekModel(SAMPLE_ENTITY, 'android-arm64', 'zh', '/RelDock/');
    expect(model.repoUrl).toBe('https://github.com/beemdevelopment/Aegis');
    expect(model.homepageUrl).toBe('https://getaegis.app/');
    expect(model.releaseUrl).toBe('https://github.com/beemdevelopment/Aegis/releases/tag/v3.4.3');
    expect(model.publishedDate).toBe('2026-09-06');
    expect(model.releaseSummary).toBe('## New features\n* Import support\n<img src=x onerror=alert(1)>');
  });

  it('sanitizes unsafe URLs, invalid dates, and blank summaries cleanly', () => {
    const unsafeApp: AppEntity = {
      ...SAMPLE_ENTITY,
      homepage: 'javascript:alert(1)',
      release: {
        ...SAMPLE_ENTITY.release,
        htmlUrl: 'http://insecure.example.com/release',
        publishedAt: 'not-a-date',
        summary: '   \n\t  ',
      },
    };
    const model = resolvePeekModel(unsafeApp, 'android-arm64', 'en', '/');
    expect(model.repoUrl).toBe('https://github.com/beemdevelopment/Aegis');
    expect(model.homepageUrl).toBeNull();
    expect(model.releaseUrl).toBeNull();
    expect(model.publishedDate).toBe('');
    expect(model.releaseSummary).toBeNull();
  });
});

describe('AppPeekMeta rendering & XSS protection', () => {
  let mountedRoot: MockElement | null = null;

  afterEach(() => {
    if (mountedRoot) {
      act(() => {
        render(null, mountedRoot as unknown as Element);
      });
      mountedRoot = null;
    }
    vi.unstubAllGlobals();
  });

  it('renders safe external links, license/date facts, and collapsed safe-markdown release summary without DOM injection', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    const model = resolvePeekModel(SAMPLE_ENTITY, 'android-arm64', 'zh', '/RelDock/');

    act(() => {
      render(
        h(AppPeekMeta, { app: SAMPLE_ENTITY, model, locale: 'zh' }),
        root as unknown as Element,
      );
    });

    const links = root.findAll((el) => el.localName === 'a');
    expect(links).toHaveLength(4);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://github.com/beemdevelopment/Aegis',
      'https://getaegis.app/',
      'https://github.com/beemdevelopment/Aegis/releases/tag/v3.4.3',
      'https://github.com/beemdevelopment/Aegis/releases/tag/v3.4.3',
    ]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }

    expect(root.textContent).toContain('beemdevelopment/Aegis ↗');
    expect(root.textContent).toContain('官方网站 ↗');
    expect(root.textContent).toContain('官方发布页 ↗');
    expect(root.textContent).toContain('查看完整更新日志 ↗');
    expect(root.textContent).toContain('GPL-3.0');
    expect(root.textContent).toContain('OSI 认证');
    expect(root.textContent).toContain('发布于 2026-09-06');

    // Visible in both Simple and Pro modes (no mode-gating attributes).
    expect(root.findAll((el) => el.getAttribute('data-pro-only') !== null)).toHaveLength(0);
    expect(root.findAll((el) => el.getAttribute('data-simple-only') !== null)).toHaveLength(0);

    // Release summary disclosure is collapsed by default and renders safe markdown without DOM injection.
    const detailsEls = root.findAll((el) => el.localName === 'details');
    expect(detailsEls).toHaveLength(1);
    expect(detailsEls[0]?.className).toContain('rd-disclosure');
    expect(detailsEls[0]?.getAttribute('open')).toBeNull();

    const summaryEl = detailsEls[0]?.findAll((el) => el.localName === 'summary')[0];
    expect(summaryEl?.textContent).toContain('本次更新摘要');
    expect(summaryEl?.findAll((el) => el.className.includes('rd-chevron'))).toHaveLength(1);

    expect(detailsEls[0]?.findAll((el) => el.localName === 'pre')).toHaveLength(0);
    const headings = detailsEls[0]?.findAll((el) => el.localName === 'h4') ?? [];
    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent).toBe('New features');
    const items = detailsEls[0]?.findAll((el) => el.localName === 'li') ?? [];
    expect(items).toHaveLength(1);
    expect(items[0]?.textContent).toBe('Import support');
    expect(detailsEls[0]?.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(root.findAll((el) => el.localName === 'img')).toHaveLength(0);
    expect(root.findAll((el) => el.localName === 'script')).toHaveLength(0);
    expect(root.findAll((el) => el.getAttribute('style') !== null)).toHaveLength(0);
  });

  it('omits <details> when releaseSummary is empty and omits optional links/OSI suffix when absent', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    const minimalApp: AppEntity = {
      ...SAMPLE_ENTITY,
      homepage: undefined,
      license: { spdxId: 'NOASSERTION', osiApproved: false },
      release: {
        ...SAMPLE_ENTITY.release,
        summary: undefined,
      },
    };
    const model = resolvePeekModel(minimalApp, 'android-arm64', 'en', '/');

    act(() => {
      render(
        h(AppPeekMeta, { app: minimalApp, model, locale: 'en' }),
        root as unknown as Element,
      );
    });

    expect(root.findAll((el) => el.localName === 'details')).toHaveLength(0);
    const links = root.findAll((el) => el.localName === 'a');
    expect(links).toHaveLength(2);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://github.com/beemdevelopment/Aegis',
      'https://github.com/beemdevelopment/Aegis/releases/tag/v3.4.3',
    ]);
    expect(root.textContent).toContain('NOASSERTION');
    expect(root.textContent).not.toContain('OSI Approved');
    expect(root.textContent).toContain('Released 2026-09-06');
  });

  it('omits <details> when releaseSummary contains only markdown images or badges', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    const imageOnlyApp: AppEntity = {
      ...SAMPLE_ENTITY,
      release: {
        ...SAMPLE_ENTITY.release,
        summary:
          '![image](https://github.com/rustdesk/rustdesk/assets/71636191/83754a64-31b8-47f0-8570-da22207759a9)\n\n[![Badge](https://img.shields.io/badge/a-b-blue)](https://example.com)',
      },
    };
    const model = resolvePeekModel(imageOnlyApp, 'android-arm64', 'zh', '/RelDock/');

    act(() => {
      render(
        h(AppPeekMeta, { app: imageOnlyApp, model, locale: 'zh' }),
        root as unknown as Element,
      );
    });

    expect(root.findAll((el) => el.localName === 'details')).toHaveLength(0);
    expect(root.findAll((el) => el.localName === 'img')).toHaveLength(0);
    expect(root.textContent).not.toContain('image');
  });

  it('renders a subtle alternativesTo line in zh and en only when alternativesTo is non-empty', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    const withAlts: AppEntity = {
      ...SAMPLE_ENTITY,
      alternativesTo: ['Google Authenticator', 'Authy'],
    };

    const zhModel = resolvePeekModel(withAlts, 'android-arm64', 'zh', '/RelDock/');
    expect(zhModel.alternativesTo).toEqual(['Google Authenticator', 'Authy']);
    act(() => {
      render(h(AppPeekMeta, { app: withAlts, model: zhModel, locale: 'zh' }), root as unknown as Element);
    });
    expect(root.textContent).toContain('类似：Google Authenticator · Authy');

    const enModel = resolvePeekModel(withAlts, 'android-arm64', 'en', '/');
    act(() => {
      render(h(AppPeekMeta, { app: withAlts, model: enModel, locale: 'en' }), root as unknown as Element);
    });
    expect(root.textContent).toContain('Similar to: Google Authenticator · Authy');

    const withoutAltsModel = resolvePeekModel(SAMPLE_ENTITY, 'android-arm64', 'zh', '/');
    act(() => {
      render(
        h(AppPeekMeta, { app: SAMPLE_ENTITY, model: withoutAltsModel, locale: 'zh' }),
        root as unknown as Element,
      );
    });
    expect(root.textContent).not.toContain('类似：');
  });
});
