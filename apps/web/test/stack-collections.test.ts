import type { CollectionEntry } from '@reldock/schema';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StackCollectionsPanel } from '../src/islands/StackCollectionsPanel';
import { mergeCollectionApps, type StackCatalogApp } from '../src/lib/stack-catalog';
import type { InstalledAppsMap } from '../src/lib/storage';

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
  readonly listeners = new Map<string, Array<(e: unknown) => void>>();
  onclick: unknown = null;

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
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = before ? this.childNodes.indexOf(before) : -1;
    if (idx >= 0) this.childNodes.splice(idx, 0, child);
    else this.childNodes.push(child);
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

  addEventListener(type: string, handler: (e: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(handler);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, handler: (e: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    const idx = list.indexOf(handler);
    if (idx >= 0) list.splice(idx, 1);
  }

  click(): void {
    for (const fn of this.listeners.get('click') ?? []) {
      fn.call(this, {
        type: 'click',
        target: this,
        currentTarget: this,
        preventDefault: () => {},
        stopPropagation: () => {},
      });
    }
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
  vi.stubGlobal('document', {
    createElement: (tag: string) => new MockElement(tag),
    createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    createTextNode: (text: string) => new MockText(text),
  });
  return root;
}

const CATALOG_APPS: StackCatalogApp[] = [
  {
    id: 'localsend',
    name: 'LocalSend',
    repo: 'localsend/localsend',
    i18n: { zh: '局域网互传', en: 'LAN file sharing' },
    latestTag: 'v1.19.1',
    publishedAt: '2026-12-12T00:00:00Z',
    releaseUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1',
    frozen: false,
    iconUrl: '/icons/localsend.webp',
    detailUrl: '/zh/app/localsend/',
    platforms: ['macos', 'windows'],
    ecosystems: {},
    release: { tag: 'v1.19.1', htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1' },
    assets: [],
  },
  {
    id: 'peazip',
    name: 'PeaZip',
    repo: 'peazip/PeaZip',
    i18n: { zh: '开源解压工具', en: 'Open-source archiver' },
    latestTag: '10.2.0',
    publishedAt: '2026-12-10T00:00:00Z',
    releaseUrl: 'https://github.com/peazip/PeaZip/releases/tag/10.2.0',
    frozen: false,
    iconUrl: '/icons/peazip.webp',
    detailUrl: '/zh/app/peazip/',
    platforms: ['windows', 'linux'],
    ecosystems: {},
    release: { tag: '10.2.0', htmlUrl: 'https://github.com/peazip/PeaZip/releases/tag/10.2.0' },
    assets: [],
  },
  {
    id: 'frozen-tool',
    name: 'FrozenTool',
    repo: 'example/frozen-tool',
    i18n: { zh: '异常冻结测试项', en: 'Frozen test app' },
    latestTag: 'v2.0.0',
    publishedAt: '2026-12-10T00:00:00Z',
    releaseUrl: 'https://github.com/example/frozen-tool/releases/tag/v2.0.0',
    frozen: true,
    iconUrl: '/icons/frozen-tool.webp',
    detailUrl: '/zh/app/frozen-tool/',
    platforms: ['windows'],
    ecosystems: {},
    release: { tag: 'v2.0.0', htmlUrl: 'https://github.com/example/frozen-tool/releases/tag/v2.0.0' },
    assets: [],
  },
];

const CATALOG_MAP = new Map(CATALOG_APPS.map((a) => [a.id, a]));

const COLLECTIONS: CollectionEntry[] = [
  {
    id: 'new-pc-essentials',
    name: { zh: '新机基础包', en: 'New PC Essentials' },
    description: { zh: '新电脑必备开源软件组合。', en: 'Essentials for a new PC.' },
    apps: ['localsend', 'peazip', 'frozen-tool'],
  },
];

describe('StackCollectionsPanel', () => {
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

  it('returns null when collections array is empty', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    act(() => {
      render(
        h(StackCollectionsPanel, {
          locale: 'zh',
          collections: [],
          catalogById: CATALOG_MAP,
          installed: {},
          hasSavedApps: false,
          onImportCollection: () => ({ addedCount: 0, alreadySavedCount: 0, skippedFrozenCount: 0 }),
        }),
        root as unknown as Element,
      );
    });
    expect(root.childNodes).toHaveLength(0);
  });

  it('expands directly in empty state (hasSavedApps=false) and collapses inside <details> when non-empty', () => {
    const root = setupMockDocument();
    mountedRoot = root;

    act(() => {
      render(
        h(StackCollectionsPanel, {
          locale: 'zh',
          collections: COLLECTIONS,
          catalogById: CATALOG_MAP,
          installed: {},
          hasSavedApps: false,
          onImportCollection: () => ({ addedCount: 2, alreadySavedCount: 0, skippedFrozenCount: 1 }),
        }),
        root as unknown as Element,
      );
    });

    expect(root.findAll((el) => el.localName === 'details')).toHaveLength(0);
    expect(root.findAll((el) => el.getAttribute('data-collections-panel') === 'expanded')).toHaveLength(1);
    expect(root.textContent).toContain('新机基础包');
    expect(root.textContent).toContain('LocalSend');
    expect(root.textContent).toContain('PeaZip');
    expect(root.findAll((el) => el.getAttribute('style') !== null)).toHaveLength(0);

    // Non-empty state -> native collapsed <details class="rd-disclosure rd-card ...">
    act(() => {
      render(
        h(StackCollectionsPanel, {
          locale: 'zh',
          collections: COLLECTIONS,
          catalogById: CATALOG_MAP,
          installed: { localsend: { tag: 'v1.10.0', savedAt: '2026-01-01T00:00:00Z' } },
          hasSavedApps: true,
          onImportCollection: () => ({ addedCount: 1, alreadySavedCount: 1, skippedFrozenCount: 1 }),
        }),
        root as unknown as Element,
      );
    });

    const detailsEls = root.findAll((el) => el.localName === 'details');
    expect(detailsEls).toHaveLength(1);
    expect(detailsEls[0]?.className).toContain('rd-disclosure');
    expect(detailsEls[0]?.className).toContain('rd-card');
    expect(detailsEls[0]?.getAttribute('open')).toBeNull();
    expect(detailsEls[0]?.getAttribute('data-collections-panel')).toBe('collapsed');
  });

  it('imports safely on click: skips frozen apps, preserves old saved tags, and shows clear feedback', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    let installed: InstalledAppsMap = {
      localsend: { tag: 'v1.10.0', savedAt: '2026-01-01T00:00:00Z' },
    };

    const onImport = (col: CollectionEntry) => {
      const merged = mergeCollectionApps(col.apps, installed, CATALOG_MAP, null, '2026-12-29T00:00:00Z');
      installed = merged.nextInstalled;
      return {
        addedCount: merged.addedCount,
        alreadySavedCount: merged.alreadySavedCount,
        skippedFrozenCount: merged.skippedFrozenCount,
      };
    };

    act(() => {
      render(
        h(StackCollectionsPanel, {
          locale: 'zh',
          collections: COLLECTIONS,
          catalogById: CATALOG_MAP,
          installed,
          hasSavedApps: true,
          onImportCollection: onImport,
        }),
        root as unknown as Element,
      );
    });

    const btn = root.findAll((el) => el.getAttribute('data-import-collection') === 'new-pc-essentials')[0];
    expect(btn).toBeDefined();

    act(() => {
      btn!.click();
    });

    // Existing localsend old version tag MUST remain untouched, frozen-tool MUST be skipped, peazip added
    expect(installed.localsend?.tag).toBe('v1.10.0');
    expect(installed.peazip?.tag).toBe('10.2.0');
    expect(installed['frozen-tool']).toBeUndefined();
    expect(root.textContent).toContain('已导入 1 款（跳过 1 款已收藏，跳过 1 款暂停下载的异常软件）');
  });
});
