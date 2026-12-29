import type { AppEntity } from '@reldock/schema';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppPeekModal, type PeekRequest } from '../src/islands/AppPeekModal';
import { clearAppDetailCache, resolvePeekModel } from '../src/lib/peek-client';
import { setActiveTarget, toggleInstalledApp } from '../src/lib/storage';
import { resolveAssetForTarget } from '../src/lib/targets';

const NEO_BACKUP_ENTITY: AppEntity = {
  schemaVersion: 1,
  id: 'neo-backup',
  repo: 'NeoApplications/Neo-Backup',
  repoDatabaseId: 226567781,
  ownerId: 101910870,
  name: 'Neo Backup',
  categories: ['sync-backup', 'utilities'],
  i18n: {
    zh: '专为已 Root 安卓手机打造的开源全量备份工具。',
    en: 'Open-source Android backup manager for rooted devices.',
  },
  license: { spdxId: 'AGPL-3.0', osiApproved: true },
  iconPath: 'icons/neo-backup.webp',
  platforms: ['android'],
  ecosystems: { fdroid: 'com.machiav3lli.backup' },
  notes: {
    android: {
      zh: '仅适用于已获取 Root 权限的安卓设备。',
      en: 'For rooted Android devices only.',
    },
  },
  release: {
    tag: '8.4.0-1',
    publishedAt: '2026-11-27T13:51:13Z',
    htmlUrl: 'https://github.com/NeoApplications/Neo-Backup/releases/tag/8.4.0-1',
    prerelease: false,
  },
  assets: [],
  assetGroups: [
    {
      os: 'android',
      arch: 'universal',
      recommended: {
        name: 'Neo_Backup_8.4.0-1_release.apk',
        downloadUrl:
          'https://github.com/NeoApplications/Neo-Backup/releases/download/8.4.0-1/Neo_Backup_8.4.0-1_release.apk',
        size: 10376177,
        os: 'android',
        arch: 'universal',
        format: 'apk',
        installMode: 'package',
        score: 0.85,
        recommended: true,
        matchedBy: 'heuristic',
        sha256: '5a1430525cf89f10e0b081d2992678aa19d32d88abdbede4f38a840e839a78e4',
        reasons: ['format:apk(+0.50)', 'arch:inferred-universal(+0.35)'],
      },
      alternatives: [],
    },
  ],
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

const MACOS_UNIVERSAL_ENTITY: AppEntity = {
  ...NEO_BACKUP_ENTITY,
  id: 'iina',
  repo: 'iina/iina',
  name: 'IINA',
  i18n: { zh: 'macOS 现代开源视频播放器', en: 'Modern media player for macOS' },
  iconPath: 'icons/iina.webp',
  platforms: ['macos'],
  ecosystems: { homebrewCask: 'iina' },
  notes: {},
  release: {
    tag: 'v1.3.5',
    publishedAt: '2026-10-01T00:00:00Z',
    htmlUrl: 'https://github.com/iina/iina/releases/tag/v1.3.5',
    prerelease: false,
  },
  assetGroups: [
    {
      os: 'macos',
      arch: 'universal',
      recommended: {
        name: 'IINA.v1.3.5.dmg',
        downloadUrl: 'https://github.com/iina/iina/releases/download/v1.3.5/IINA.v1.3.5.dmg',
        size: 62000000,
        os: 'macos',
        arch: 'universal',
        format: 'dmg',
        installMode: 'installer',
        score: 0.9,
        recommended: true,
        matchedBy: 'heuristic',
        sha256: 'c'.repeat(64),
        reasons: [],
      },
      alternatives: [],
    },
  ],
};

const WINDOWS_APP_ENTITY: AppEntity = {
  ...NEO_BACKUP_ENTITY,
  id: 'localsend',
  repo: 'localsend/localsend',
  name: 'LocalSend',
  i18n: { zh: '局域网文件互传工具', en: 'Local Wi-Fi file sharing' },
  iconPath: 'icons/localsend.webp',
  platforms: ['windows'],
  ecosystems: { winget: 'LocalSend.LocalSend' },
  notes: {},
  release: {
    tag: 'v1.19.1',
    publishedAt: '2026-12-12T13:22:09Z',
    htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1',
    prerelease: false,
  },
  assetGroups: [
    {
      os: 'windows',
      arch: 'x64',
      recommended: {
        name: 'LocalSend-1.19.1-win-x64.exe',
        downloadUrl:
          'https://github.com/localsend/localsend/releases/download/v1.19.1/LocalSend-1.19.1-win-x64.exe',
        size: 19942288,
        os: 'windows',
        arch: 'x64',
        format: 'exe',
        installMode: 'installer',
        score: 0.9,
        recommended: true,
        matchedBy: 'heuristic',
        sha256: 'b'.repeat(64),
        reasons: [],
      },
      alternatives: [],
    },
  ],
};

class MockClassList {
  private readonly tokens = new Set<string>();
  add(...names: string[]): void {
    for (const name of names) this.tokens.add(name);
  }
  remove(...names: string[]): void {
    for (const name of names) this.tokens.delete(name);
  }
  contains(name: string): boolean {
    return this.tokens.has(name);
  }
}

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
  readonly dataset: Record<string, string> = {};
  readonly classList = new MockClassList();
  readonly attributes = new Map<string, string>();
  private readonly target = new EventTarget();
  focused = false;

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

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    this.target.addEventListener(type, listener);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    this.target.removeEventListener(type, listener);
  }

  dispatchEvent(event: Event): boolean {
    return this.target.dispatchEvent(event);
  }

  focus(): void {
    this.focused = true;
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

function setupMockBrowserDom(initialTarget: string) {
  const storage = new Map<string, string>();
  const windowTarget = new EventTarget();
  const documentElement = new MockElement('html');
  documentElement.dataset.target = initialTarget;
  const body = new MockElement('body');
  const root = new MockElement('div');
  body.appendChild(root);

  const mockDocument = {
    documentElement,
    body,
    createElement: (tag: string) => new MockElement(tag),
    createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    createTextNode: (text: string) => new MockText(text),
    querySelector: (selector: string) => {
      if (selector === 'meta[name="reldock-base"]') {
        return { getAttribute: () => '/RelDock/' };
      }
      if (selector === 'meta[name="reldock-storage-prefix"]') {
        return { getAttribute: () => 'reldock' };
      }
      return null;
    },
  };

  const mockWindow = {
    document: mockDocument,
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, String(v));
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
      clear: () => {
        storage.clear();
      },
    },
    addEventListener: windowTarget.addEventListener.bind(windowTarget),
    removeEventListener: windowTarget.removeEventListener.bind(windowTarget),
    dispatchEvent: windowTarget.dispatchEvent.bind(windowTarget),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };

  vi.stubGlobal('document', mockDocument);
  vi.stubGlobal('window', mockWindow);

  return { root, body, documentElement, storage };
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('resolveAssetForTarget & resolvePeekModel universal fallback', () => {
  it('matches android/universal APK under android-arm64 (e.g. Neo Backup) and rejects windows-x64', () => {
    const resolvedAndroid = resolveAssetForTarget(NEO_BACKUP_ENTITY, 'android-arm64');
    expect(resolvedAndroid).not.toBeNull();
    expect(resolvedAndroid?.asset.name).toBe('Neo_Backup_8.4.0-1_release.apk');
    expect(resolvedAndroid?.isCompatFallback).toBe(false);

    const peekAndroid = resolvePeekModel(NEO_BACKUP_ENTITY, 'android-arm64', 'zh', '/RelDock/');
    expect(peekAndroid.currentOs).toBe('android');
    expect(peekAndroid.resolved?.asset.downloadUrl).toContain('Neo_Backup_8.4.0-1_release.apk');
    expect(peekAndroid.androidStores?.fdroidUrl).toContain('com.machiav3lli.backup');
    expect(peekAndroid.installNote).toContain('Root');

    expect(resolveAssetForTarget(NEO_BACKUP_ENTITY, 'windows-x64')).toBeNull();
    expect(resolvePeekModel(NEO_BACKUP_ENTITY, 'windows-x64', 'zh', '/RelDock/').resolved).toBeNull();
  });

  it('matches macos/universal DMG under both macos-arm64 and macos-x64 without compat fallback', () => {
    const arm64 = resolveAssetForTarget(MACOS_UNIVERSAL_ENTITY, 'macos-arm64');
    const x64 = resolveAssetForTarget(MACOS_UNIVERSAL_ENTITY, 'macos-x64');
    expect(arm64?.asset.name).toBe('IINA.v1.3.5.dmg');
    expect(arm64?.isCompatFallback).toBe(false);
    expect(x64?.asset.name).toBe('IINA.v1.3.5.dmg');
    expect(x64?.isCompatFallback).toBe(false);

    const peekMacArm = resolvePeekModel(MACOS_UNIVERSAL_ENTITY, 'macos-arm64', 'zh', '/RelDock/');
    expect(peekMacArm.currentOs).toBe('macos');
    expect(peekMacArm.resolved?.asset.name).toBe('IINA.v1.3.5.dmg');
    expect(peekMacArm.osCommands.map((c) => c.id)).toEqual(['brew']);
  });
});

describe('AppPeekModal reopen state sync regression', () => {
  let mountedRoot: MockElement | null = null;

  afterEach(() => {
    if (mountedRoot) {
      act(() => {
        render(null, mountedRoot as unknown as Element);
      });
      mountedRoot = null;
    }
    clearAppDetailCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubEntityFetch(entities: Record<string, AppEntity>): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const match = /\/api\/v1\/apps\/([^/]+)\.json$/.exec(url);
        const id = match ? decodeURIComponent(match[1]) : '';
        const payload = entities[id];
        return payload ? { ok: true, json: async () => payload } : { ok: false, status: 404 };
      }),
    );
  }

  async function renderAndFlush(root: MockElement, request: PeekRequest | null): Promise<void> {
    act(() => {
      render(
        h(AppPeekModal, { locale: 'zh', request, onClose: () => undefined }),
        root as unknown as Element,
      );
    });
    await act(async () => {
      await flushMicrotasks();
    });
  }

  it('syncs target and saved state immediately when reopened after closed-state device switch and save toggle', async () => {
    const { root, body } = setupMockBrowserDom('windows-x64');
    mountedRoot = root;
    stubEntityFetch({ localsend: WINDOWS_APP_ENTITY, 'neo-backup': NEO_BACKUP_ENTITY });

    const neoRequest: PeekRequest = {
      id: 'neo-backup',
      detailUrl: '/RelDock/zh/app/neo-backup/',
      initialName: 'Neo Backup',
    };

    // 1. Open modal under windows-x64 -> Neo Backup is unsupported and unsaved.
    await renderAndFlush(root, neoRequest);
    expect(body.classList.contains('rd-modal-open')).toBe(true);
    expect(root.textContent).toContain('此软件暂不提供当前所选设备的安装包');
    expect(root.textContent).not.toContain('下载安装包');
    const initialSaveBtn = root.findAll(
      (el) => el.localName === 'button' && el.getAttribute('aria-pressed') !== null,
    )[0];
    expect(initialSaveBtn?.textContent).toBe('+收藏');
    expect(initialSaveBtn?.getAttribute('aria-pressed')).toBe('false');

    // 2. Close modal (component stays mounted while rendering null, unsubscribing STATE_CHANGE_EVENT).
    await renderAndFlush(root, null);
    expect(body.classList.contains('rd-modal-open')).toBe(false);
    expect(root.childNodes).toHaveLength(0);

    // 3. Switch device to android-arm64 and save Neo Backup while modal is closed.
    setActiveTarget('android-arm64');
    toggleInstalledApp('neo-backup', '8.4.0-1');

    // 4. Reopen modal -> must immediately reflect android-arm64 universal APK download and saved state.
    await renderAndFlush(root, neoRequest);
    expect(body.classList.contains('rd-modal-open')).toBe(true);
    expect(root.textContent).toContain('下载安装包');
    expect(root.textContent).toContain('Neo_Backup_8.4.0-1_release.apk');
    expect(root.textContent).not.toContain('此软件暂不提供当前所选设备的安装包');

    const downloadLink = root.findAll(
      (el) => el.localName === 'a' && el.textContent.includes('下载安装包'),
    )[0];
    expect(downloadLink?.getAttribute('href')).toBe(
      'https://github.com/NeoApplications/Neo-Backup/releases/download/8.4.0-1/Neo_Backup_8.4.0-1_release.apk',
    );

    const reopenedSaveBtn = root.findAll(
      (el) => el.localName === 'button' && el.getAttribute('aria-pressed') !== null,
    )[0];
    expect(reopenedSaveBtn?.textContent).toBe('已收藏 ✓');
    expect(reopenedSaveBtn?.getAttribute('aria-pressed')).toBe('true');

    // 5. Close again, unsave & switch back to windows-x64, then reopen -> reflects reverted state.
    await renderAndFlush(root, null);
    toggleInstalledApp('neo-backup', '8.4.0-1');
    setActiveTarget('windows-x64');

    await renderAndFlush(root, neoRequest);
    expect(root.textContent).toContain('此软件暂不提供当前所选设备的安装包');
    expect(root.textContent).not.toContain('下载安装包');
    const revertedSaveBtn = root.findAll(
      (el) => el.localName === 'button' && el.getAttribute('aria-pressed') !== null,
    )[0];
    expect(revertedSaveBtn?.textContent).toBe('+收藏');
    expect(revertedSaveBtn?.getAttribute('aria-pressed')).toBe('false');
  });

  it('syncs target and saved state when opening an uncached app after closing another app', async () => {
    const { root } = setupMockBrowserDom('windows-x64');
    mountedRoot = root;
    stubEntityFetch({ localsend: WINDOWS_APP_ENTITY, 'neo-backup': NEO_BACKUP_ENTITY });

    // Open LocalSend under windows-x64 first, then close.
    await renderAndFlush(root, {
      id: 'localsend',
      detailUrl: '/RelDock/zh/app/localsend/',
      initialName: 'LocalSend',
    });
    expect(root.textContent).toContain('LocalSend-1.19.1-win-x64.exe');

    await renderAndFlush(root, null);

    // Switch to android-arm64 + favorite neo-backup while closed, then open uncached neo-backup.
    setActiveTarget('android-arm64');
    toggleInstalledApp('neo-backup', '8.4.0-1');

    await renderAndFlush(root, {
      id: 'neo-backup',
      detailUrl: '/RelDock/zh/app/neo-backup/',
      initialName: 'Neo Backup',
    });

    expect(root.textContent).toContain('下载安装包');
    expect(root.textContent).toContain('Neo_Backup_8.4.0-1_release.apk');
    const saveBtn = root.findAll(
      (el) => el.localName === 'button' && el.getAttribute('aria-pressed') !== null,
    )[0];
    expect(saveBtn?.textContent).toBe('已收藏 ✓');
    expect(saveBtn?.getAttribute('aria-pressed')).toBe('true');
  });

  it('updates live via STATE_CHANGE_EVENT while the modal remains open', async () => {
    const { root } = setupMockBrowserDom('windows-x64');
    mountedRoot = root;
    stubEntityFetch({ 'neo-backup': NEO_BACKUP_ENTITY });

    await renderAndFlush(root, {
      id: 'neo-backup',
      detailUrl: '/RelDock/zh/app/neo-backup/',
      initialName: 'Neo Backup',
    });
    expect(root.textContent).toContain('此软件暂不提供当前所选设备的安装包');

    act(() => {
      setActiveTarget('android-arm64');
      toggleInstalledApp('neo-backup', '8.4.0-1');
    });

    expect(root.textContent).toContain('下载安装包');
    expect(root.textContent).toContain('Neo_Backup_8.4.0-1_release.apk');
    const saveBtn = root.findAll(
      (el) => el.localName === 'button' && el.getAttribute('aria-pressed') !== null,
    )[0];
    expect(saveBtn?.textContent).toBe('已收藏 ✓');
    expect(saveBtn?.getAttribute('aria-pressed')).toBe('true');
  });
});
