import { encodeShareStack } from '@reldock/exporters';
import type { AppEntity, ReleaseAssetMatch } from '@reldock/schema';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMessages } from '../src/i18n';
import { AppPeekMeta } from '../src/islands/AppPeekMeta';
import { AppPeekProSection } from '../src/islands/AppPeekProSection';
import { SavedAppsList, type StackAppRow } from '../src/islands/StackItemsList';
import { StackProExporters } from '../src/islands/StackProExporters';
import { StackWorkbench } from '../src/islands/StackWorkbench';
import { resolvePeekModel, type PeekViewModel } from '../src/lib/peek-client';
import type { StackCatalogApp } from '../src/lib/stack-catalog';
import { getInstalledApps } from '../src/lib/storage';

const SAMPLE_SHA = 'a'.repeat(64);
const PHISHING_SUMMARY = '## Urgent Security Patch\nDownload our special zip from evil.example!';
const ANOMALOUS_RELEASE_URL = 'https://github.com/evil-owner/hijacked-app/releases/tag/v9.9.9-pwn';

function makeAsset(os: ReleaseAssetMatch['os'], arch: ReleaseAssetMatch['arch'], name: string, format: ReleaseAssetMatch['format']): ReleaseAssetMatch {
  return {
    name,
    downloadUrl: `https://github.com/evil-owner/hijacked-app/releases/download/v9.9.9-pwn/${name}`,
    size: 12_345_678,
    os,
    arch,
    format,
    installMode: 'installer',
    score: 0.95,
    recommended: true,
    matchedBy: 'heuristic',
    sha256: SAMPLE_SHA,
    reasons: [],
  };
}

function makeFrozenApp(): AppEntity {
  const winAsset = makeAsset('windows', 'x64', 'Hijacked-9.9.9-win-x64.exe', 'exe');
  const macAsset = makeAsset('macos', 'arm64', 'Hijacked-9.9.9-arm64.dmg', 'dmg');
  const linuxAsset = makeAsset('linux', 'x64', 'Hijacked-9.9.9-x64.AppImage', 'appimage');
  const androidAsset = makeAsset('android', 'arm64', 'Hijacked-9.9.9-arm64.apk', 'apk');

  return {
    schemaVersion: 1,
    id: 'hijacked-app',
    repo: 'evil-owner/hijacked-app',
    repoDatabaseId: 999001,
    ownerId: 999002,
    name: 'HijackedApp',
    categories: ['utilities'],
    i18n: { zh: '用于冻结拦截测试的应用。', en: 'Test app for frozen sealing.' },
    homepage: 'https://hijacked.example.org/',
    license: { spdxId: 'MIT', osiApproved: true },
    iconPath: 'icons/hijacked-app.webp',
    platforms: ['windows', 'macos', 'linux', 'android'],
    ecosystems: {
      homebrewCask: 'hijacked-cask',
      winget: 'EvilOwner.HijackedApp',
      scoop: 'extras/hijacked-app',
      flathub: 'org.evil.HijackedApp',
      fdroid: 'org.evil.hijacked',
      izzyOnDroid: 'org.evil.hijacked.izzy',
    },
    notes: {},
    release: {
      tag: 'v9.9.9-pwn',
      publishedAt: '2026-12-20T00:00:00Z',
      htmlUrl: ANOMALOUS_RELEASE_URL,
      prerelease: false,
      summary: PHISHING_SUMMARY,
    },
    assets: [winAsset, macAsset, linuxAsset, androidAsset],
    assetGroups: [
      { os: 'windows', arch: 'x64', recommended: winAsset, alternatives: [] },
      { os: 'macos', arch: 'arm64', recommended: macAsset, alternatives: [] },
      { os: 'linux', arch: 'x64', recommended: linuxAsset, alternatives: [] },
      { os: 'android', arch: 'arm64', recommended: androidAsset, alternatives: [] },
    ],
    trust: {
      tier: 'A',
      label: 'cross-registry-verified',
      repoPinned: false,
      hasDigest: true,
      immutableRelease: false,
      hasAttestation: false,
      flathubVerified: true,
      fdroidListed: true,
      crossRegistry: [],
      frozen: true,
      freezeReasons: ['owner-changed'],
    },
    syncedAt: '2026-12-29T10:00:00Z',
  };
}

const HEALTHY_STACK_APP: StackCatalogApp = {
  id: 'localsend',
  name: 'LocalSend',
  repo: 'localsend/localsend',
  i18n: { zh: '局域网互传', en: 'LAN file sharing' },
  latestTag: 'v1.19.1',
  publishedAt: '2026-12-12T00:00:00Z',
  releaseUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1',
  frozen: false,
  iconUrl: '/icons/localsend.webp',
  detailUrl: '/en/app/localsend/',
  platforms: ['macos', 'windows', 'linux', 'android'],
  ecosystems: {
    homebrewCask: 'localsend',
    winget: 'LocalSend.LocalSend',
    scoop: 'extras/localsend',
    flathub: 'org.localsend.localsend_app',
    fdroid: 'org.localsend.localsend_app',
  },
  release: { tag: 'v1.19.1', htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1' },
  assets: [],
};

const FROZEN_STACK_APP: StackCatalogApp = {
  id: 'hijacked-app',
  name: 'HijackedApp',
  repo: 'evil-owner/hijacked-app',
  i18n: { zh: '异常冻结测试项', en: 'Frozen test app' },
  latestTag: 'v9.9.9-pwn',
  publishedAt: '2026-12-20T00:00:00Z',
  releaseUrl: ANOMALOUS_RELEASE_URL,
  frozen: true,
  iconUrl: '/icons/hijacked-app.webp',
  detailUrl: '/en/app/hijacked-app/',
  platforms: ['macos', 'windows', 'linux', 'android'],
  ecosystems: {
    homebrewCask: 'hijacked-cask',
    winget: 'EvilOwner.HijackedApp',
    scoop: 'extras/hijacked-app',
    flathub: 'org.evil.HijackedApp',
    fdroid: 'org.evil.hijacked',
  },
  release: { tag: 'v9.9.9-pwn', htmlUrl: ANOMALOUS_RELEASE_URL },
  assets: [],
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

function setupMockEnv(hash = '', initialStorage: Record<string, string> = {}) {
  const root = new MockElement('div');
  const storage = new Map<string, string>(Object.entries(initialStorage));
  const windowTarget = new EventTarget();
  const locationObj = {
    origin: 'https://reldock.example.org',
    pathname: '/en/stack/',
    hash,
  };
  const mockDocument = {
    createElement: (tag: string) => new MockElement(tag),
    createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    createTextNode: (text: string) => new MockText(text),
    querySelector: (selector: string) => {
      if (selector === 'meta[name="reldock-base"]') return { getAttribute: () => '/' };
      if (selector === 'meta[name="reldock-storage-prefix"]') return { getAttribute: () => 'reldock' };
      return null;
    },
  };
  const mockWindow = {
    document: mockDocument,
    location: locationObj,
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        locationObj.pathname = url;
        locationObj.hash = '';
      },
    },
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
  return { root, storage };
}

function collectHrefs(root: MockElement): string[] {
  return root
    .findAll((el) => el.localName === 'a')
    .map((a) => a.getAttribute('href') ?? '');
}

describe('resolvePeekModel frozen sealing', () => {
  it('strips commands, external launchers, android stores, releaseUrl/summary, sha256, and VirusTotal on frozen apps', () => {
    const frozenApp = makeFrozenApp();
    for (const target of ['windows-x64', 'macos-arm64', 'linux-x64', 'android-arm64'] as const) {
      const model = resolvePeekModel(frozenApp, target, 'en', '/RelDock/');
      expect(model.frozen).toBe(true);
      expect(model.statusTone).toBe('red');
      expect(model.osCommands).toEqual([]);
      expect(model.androidStores).toBeNull();
      expect(model.externalLinks).toEqual([]);
      expect(model.releaseUrl).toBeNull();
      expect(model.releaseSummary).toBeNull();
      expect(model.sha256).toBeNull();
      expect(model.virusTotalUrl).toBeNull();
      expect(model.repoUrl).toBe('https://github.com/evil-owner/hijacked-app');
      expect(model.homepageUrl).toBe('https://hijacked.example.org/');
    }
  });
});

describe('Peek islands frozen defense-in-depth rendering', () => {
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

  it('AppPeekProSection renders zero commands, launchers, android stores, download links, or SHA-256/VT when frozen', () => {
    const { root } = setupMockEnv();
    mountedRoot = root;
    const frozenApp = makeFrozenApp();

    // Even if a tampered model passes populated fields while frozen=true, AppPeekProSection refuses to render them.
    const tamperedFrozenModel: PeekViewModel = {
      ...resolvePeekModel(frozenApp, 'android-arm64', 'en', '/RelDock/'),
      frozen: true,
      osCommands: [
        { id: 'winget', label: 'WinGet', os: 'windows', command: 'winget install --id EvilOwner.HijackedApp -e' },
        { id: 'brew', label: 'Homebrew', os: 'macos', command: 'brew install --cask hijacked-cask' },
        { id: 'scoop', label: 'Scoop', os: 'windows', command: 'scoop install extras/hijacked-app' },
        { id: 'flatpak', label: 'Flathub', os: 'linux', command: 'flatpak install flathub org.evil.HijackedApp' },
      ],
      externalLinks: [
        {
          id: 'unigetui',
          toolName: 'UniGetUI',
          os: 'windows',
          uri: 'unigetui://package?manager=Winget&id=EvilOwner.HijackedApp',
          guideHref: '/RelDock/en/app/unigetui/',
          guideExternal: false,
        },
        {
          id: 'obtainium',
          toolName: 'Obtainium',
          os: 'android',
          uri: 'obtainium://app/payload',
          guideHref: '/RelDock/en/app/obtainium/',
          guideExternal: false,
        },
        {
          id: 'komi-store',
          toolName: 'Komi Store',
          os: 'android',
          uri: 'githubstore://repo/evil-owner/hijacked-app',
          guideHref: '/RelDock/en/app/komi-store/',
          guideExternal: false,
        },
      ],
      androidStores: {
        fdroidUrl: 'https://f-droid.org/packages/org.evil.hijacked/',
        izzyUrl: 'https://apt.izzysoft.de/fdroid/index/apk/org.evil.hijacked.izzy',
      },
      sha256: SAMPLE_SHA,
      truncatedSha256: `${SAMPLE_SHA.slice(0, 12)}…`,
      virusTotalUrl: `https://www.virustotal.com/gui/file/${SAMPLE_SHA}`,
    };

    act(() => {
      render(h(AppPeekProSection, { model: tamperedFrozenModel, locale: 'en' }), root as unknown as Element);
    });

    const hrefs = collectHrefs(root);
    const text = root.textContent;
    expect(hrefs).toEqual([]);
    expect(text).not.toContain('winget');
    expect(text).not.toContain('brew');
    expect(text).not.toContain('scoop');
    expect(text).not.toContain('flatpak');
    expect(text).not.toContain('unigetui://');
    expect(text).not.toContain('obtainium://');
    expect(text).not.toContain('githubstore://');
    expect(text).not.toContain('f-droid');
    expect(text).not.toContain('izzysoft');
    expect(text).not.toContain('virustotal');
    expect(text).not.toContain(SAMPLE_SHA.slice(0, 12));
    expect(text).not.toContain('/releases/download/');
    expect(text).toContain(getMessages('en').trust.frozenSimple);
  });

  it('AppPeekMeta hides anomalous releaseUrl and phishing summary on frozen apps while keeping repo link', () => {
    const { root } = setupMockEnv();
    mountedRoot = root;
    const frozenApp = makeFrozenApp();
    const tamperedModel: PeekViewModel = {
      ...resolvePeekModel(frozenApp, 'windows-x64', 'en', '/'),
      releaseUrl: ANOMALOUS_RELEASE_URL,
      releaseSummary: PHISHING_SUMMARY,
    };

    act(() => {
      render(h(AppPeekMeta, { app: frozenApp, model: tamperedModel, locale: 'en' }), root as unknown as Element);
    });

    const hrefs = collectHrefs(root);
    expect(hrefs).toEqual([
      'https://github.com/evil-owner/hijacked-app',
      'https://hijacked.example.org/',
    ]);
    expect(hrefs.some((u) => u.includes('/releases/'))).toBe(false);
    expect(root.findAll((el) => el.localName === 'details')).toHaveLength(0);
    expect(root.textContent).not.toContain('Urgent Security Patch');
    expect(root.textContent).not.toContain('evil.example');
  });
});

describe('My Apps stack & Pro exporters frozen sealing', () => {
  let mountedRoot: MockElement | null = null;

  afterEach(() => {
    if (mountedRoot) {
      act(() => {
        render(null, mountedRoot as unknown as Element);
      });
      mountedRoot = null;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('SavedAppsList shows red frozen status dot, hides releaseUrl, and suppresses update prompts for frozen rows', () => {
    const { root } = setupMockEnv();
    mountedRoot = root;
    const rows: StackAppRow[] = [
      {
        app: FROZEN_STACK_APP,
        savedTag: 'v1.0.0',
        latestTag: 'v9.9.9-pwn',
        releaseUrl: ANOMALOUS_RELEASE_URL,
        hasUpdate: true,
        frozen: true,
      },
    ];

    act(() => {
      render(
        h(SavedAppsList, { locale: 'en', rows, catalogUrl: '/en/' }),
        root as unknown as Element,
      );
    });

    const dots = root.findAll((el) => el.className.includes('rd-dot'));
    expect(dots.some((d) => d.className.includes('rd-dot-red'))).toBe(true);
    expect(dots.some((d) => d.className.includes('rd-dot-amber'))).toBe(false);
    expect(root.textContent).toContain(getMessages('en').trust.frozenSimple);
    expect(root.textContent).not.toContain('v9.9.9-pwn');
    expect(root.textContent).not.toContain(getMessages('en').stack.markUpdatedBtn);
    expect(root.textContent).not.toContain(getMessages('en').stack.viewReleaseLink);

    const hrefs = collectHrefs(root);
    expect(hrefs.every((u) => u === '/en/app/hijacked-app/')).toBe(true);
    expect(hrefs.some((u) => u.includes('/releases/'))).toBe(false);
  });

  it('StackProExporters excludes frozen apps from .ubundle, Brewfile, winget, scoop, flatpak, Obtainium, and OPML', () => {
    const { root } = setupMockEnv();
    mountedRoot = root;

    act(() => {
      render(
        h(StackProExporters, {
          locale: 'en',
          selectedApps: [HEALTHY_STACK_APP, FROZEN_STACK_APP],
        }),
        root as unknown as Element,
      );
    });

    const tabButtons = root.findAll((el) => el.localName === 'button' && el.getAttribute('role') === 'tab');
    expect(tabButtons).toHaveLength(7);
    const expectedMarkers = [
      '"packages"',
      'cask "localsend"',
      '"PackageIdentifier": "LocalSend.LocalSend"',
      'scoop install',
      'flatpak install',
      '"apps"',
      '<opml',
    ];

    for (let i = 0; i < tabButtons.length; i += 1) {
      const tab = tabButtons[i]!;
      act(() => {
        tab.click();
      });
      const codeBlocks = root.findAll((el) => el.localName === 'code');
      expect(codeBlocks).toHaveLength(1);
      const output = codeBlocks[0]?.textContent ?? '';
      expect(output).toContain(expectedMarkers[i]!);
      expect(output).not.toContain('hijacked-app');
      expect(output).not.toContain('HijackedApp');
      expect(output).not.toContain('hijacked-cask');
      expect(output).not.toContain('org.evil');
      expect(output).not.toContain('evil-owner');
      expect(output.toLowerCase()).toContain('localsend');
    }

    // When ONLY frozen apps are selected, renders noEligibleApps and zero <code> output.
    act(() => {
      render(
        h(StackProExporters, {
          locale: 'en',
          selectedApps: [FROZEN_STACK_APP],
        }),
        root as unknown as Element,
      );
    });
    expect(root.findAll((el) => el.localName === 'code')).toHaveLength(0);
    expect(root.textContent).toContain(getMessages('en').stack.noEligibleApps);
  });

  it('StackWorkbench skips frozen apps when importing shared stack links and strips them from exporters', async () => {
    const encoded = encodeShareStack({ title: 'Team', ids: ['localsend', 'hijacked-app'] });
    const { root } = setupMockEnv(encoded.hash);
    mountedRoot = root;

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          localsend: {
            tag: 'v1.19.1',
            publishedAt: '2026-12-12T00:00:00Z',
            url: HEALTHY_STACK_APP.releaseUrl,
            frozen: false,
          },
          'hijacked-app': {
            tag: 'v9.9.9-pwn',
            publishedAt: '2026-12-20T00:00:00Z',
            url: ANOMALOUS_RELEASE_URL,
            frozen: true,
          },
        }),
      })),
    );

    act(() => {
      render(
        h(StackWorkbench, {
          locale: 'en',
          catalog: [HEALTHY_STACK_APP, FROZEN_STACK_APP],
          catalogUrl: '/en/',
        }),
        root as unknown as Element,
      );
    });

    const importBtn = root.findAll(
      (el) => el.localName === 'button' && el.textContent === getMessages('en').stack.sharedImportBtn,
    )[0];
    expect(importBtn).toBeDefined();

    act(() => {
      importBtn!.click();
    });

    const saved = getInstalledApps();
    expect(saved.localsend).toBeDefined();
    expect(saved['hijacked-app']).toBeUndefined();

    // Also verify when a frozen app is already in localStorage, StackWorkbench hides its release link and excludes it from exporters.
    const preSaved = setupMockEnv('', {
      'reldock:installed': JSON.stringify({
        localsend: { tag: 'v1.19.1', savedAt: '2026-12-12T00:00:00Z' },
        'hijacked-app': { tag: 'v1.0.0', savedAt: '2026-12-10T00:00:00Z' },
      }),
    });
    mountedRoot = preSaved.root;
    act(() => {
      render(
        h(StackWorkbench, {
          locale: 'en',
          catalog: [HEALTHY_STACK_APP, FROZEN_STACK_APP],
          catalogUrl: '/en/',
        }),
        preSaved.root as unknown as Element,
      );
    });
    const wbHrefs = collectHrefs(preSaved.root);
    expect(wbHrefs).not.toContain(ANOMALOUS_RELEASE_URL);
    const exporterCode = preSaved.root.findAll((el) => el.localName === 'code')[0]?.textContent ?? '';
    expect(exporterCode).toContain('LocalSend.LocalSend');
    expect(exporterCode).not.toContain('HijackedApp');
    expect(exporterCode).not.toContain('hijacked-app');
  });
});
