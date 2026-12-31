import { buildObtainiumDeepLink } from '@reldock/exporters';
import type { AppEntity } from '@reldock/schema';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppPeekProSection } from '../src/islands/AppPeekProSection';
import {
  buildExternalAppLinks,
  buildExternalAppLinksForOs,
  groupExternalAppLinksByOs,
} from '../src/lib/external-links';
import { resolvePeekModel } from '../src/lib/peek-client';

function makeApp(overrides: Partial<AppEntity> = {}): AppEntity {
  return {
    schemaVersion: 1,
    id: 'localsend',
    repo: 'localsend/localsend',
    repoDatabaseId: 123456,
    ownerId: 654321,
    name: 'LocalSend',
    categories: ['file-transfer'],
    i18n: {
      zh: '跨平台局域网文件互传工具。',
      en: 'Cross-platform local Wi-Fi file sharing tool.',
    },
    homepage: 'https://localsend.org/',
    license: { spdxId: 'MIT', osiApproved: true },
    iconPath: 'icons/localsend.webp',
    platforms: ['macos', 'windows', 'android', 'linux'],
    ecosystems: {
      winget: 'LocalSend.LocalSend',
      scoop: 'extras/localsend',
      flathub: 'org.localsend.localsend_app',
      fdroid: 'org.localsend.localsend_app',
    },
    notes: {},
    release: {
      tag: 'v1.19.1',
      publishedAt: '2026-12-12T13:22:09Z',
      htmlUrl: 'https://github.com/localsend/localsend/releases/tag/v1.19.1',
      prerelease: false,
    },
    assets: [],
    assetGroups: [],
    trust: {
      tier: 'A',
      label: 'cross-registry-verified',
      repoPinned: true,
      hasDigest: true,
      immutableRelease: true,
      hasAttestation: false,
      flathubVerified: true,
      fdroidListed: true,
      crossRegistry: [],
      frozen: false,
      freezeReasons: [],
    },
    syncedAt: '2026-12-29T10:00:55.756Z',
    ...overrides,
  };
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

  addEventListener(): void {}

  removeEventListener(): void {}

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

describe('buildExternalAppLinks protocol shapes & encoding', () => {
  it('emits all 4 allowlisted protocols with exact URI syntax and guide links', () => {
    const app = makeApp();
    const links = buildExternalAppLinks(app, 'zh', '/RelDock/');

    const unigetui = links.find((l) => l.id === 'unigetui');
    expect(unigetui).toEqual({
      id: 'unigetui',
      toolName: 'UniGetUI',
      os: 'windows',
      uri: 'unigetui://package?manager=Winget&id=LocalSend.LocalSend&name=LocalSend',
      guideHref: '/RelDock/zh/app/unigetui/',
      guideExternal: false,
    });

    const obtainium = links.find((l) => l.id === 'obtainium');
    const expectedObtainium = buildObtainiumDeepLink(app, app.release.htmlUrl).deepLink;
    expect(obtainium).toEqual({
      id: 'obtainium',
      toolName: 'Obtainium',
      os: 'android',
      uri: expectedObtainium,
      guideHref: '/RelDock/zh/app/obtainium/',
      guideExternal: false,
    });
    expect(obtainium?.uri.startsWith('obtainium://app/')).toBe(true);

    const flathub = links.find((l) => l.id === 'flathub');
    expect(flathub).toEqual({
      id: 'flathub',
      toolName: 'Flathub',
      os: 'linux',
      uri: 'appstream://org.localsend.localsend_app',
      guideHref: 'https://flathub.org/apps/org.localsend.localsend_app',
      guideExternal: true,
    });

    const komiLinks = links.filter((l) => l.id === 'komi-store');
    expect(komiLinks.map((l) => l.os)).toEqual(['android', 'windows', 'linux']);
    for (const komi of komiLinks) {
      expect(komi.uri).toBe('githubstore://repo/localsend/localsend');
      expect(komi.guideHref).toBe('/RelDock/zh/app/komi-store/');
      expect(komi.guideExternal).toBe(false);
    }
  });

  it('falls back to Scoop for UniGetUI and URL-encodes special characters safely', () => {
    const app = makeApp({
      name: 'PeaZip & Friends? #1',
      ecosystems: { scoop: 'extras/peazip' },
      platforms: ['windows'],
    });
    const links = buildExternalAppLinks(app, 'en', '/');
    const unigetui = links.find((l) => l.id === 'unigetui');
    expect(unigetui?.uri).toBe(
      'unigetui://package?manager=Scoop&id=extras%2Fpeazip&name=PeaZip+%26+Friends%3F+%231',
    );
    expect(unigetui?.guideHref).toBe('/en/app/unigetui/');
  });

  it('matches @reldock/exporters buildObtainiumDeepLink byte-for-byte including multi-APK filter regex', () => {
    const multiApkApp = makeApp({
      assets: [
        {
          name: 'app-arm64.apk',
          downloadUrl: 'https://github.com/localsend/localsend/releases/download/v1/app-arm64.apk',
          size: 1000,
          os: 'android',
          arch: 'arm64',
          format: 'apk',
          installMode: 'package',
          score: 0.9,
          recommended: true,
          matchedBy: 'heuristic',
          reasons: [],
        },
        {
          name: 'app-x64.apk',
          downloadUrl: 'https://github.com/localsend/localsend/releases/download/v1/app-x64.apk',
          size: 1000,
          os: 'android',
          arch: 'x64',
          format: 'apk',
          installMode: 'package',
          score: 0.8,
          recommended: false,
          matchedBy: 'heuristic',
          reasons: [],
        },
      ],
    });
    const expected = buildObtainiumDeepLink(multiApkApp, multiApkApp.release.htmlUrl).deepLink;
    const defaultLink = buildExternalAppLinksForOs(multiApkApp, 'android', 'en', '/').find(
      (l) => l.id === 'obtainium',
    );
    const exporterLink = buildExternalAppLinksForOs(multiApkApp, 'android', 'en', '/', {
      buildObtainiumUri: (a) => buildObtainiumDeepLink(a, a.release.htmlUrl).deepLink,
    }).find((l) => l.id === 'obtainium');

    expect(defaultLink?.uri).toBe(expected);
    expect(exporterLink?.uri).toBe(expected);
  });

  it('normalizes root and subpath bases cleanly', () => {
    const app = makeApp({ platforms: ['windows'], ecosystems: { winget: 'LocalSend.LocalSend' } });
    expect(buildExternalAppLinks(app, 'en', '/')[0]?.guideHref).toBe('/en/app/unigetui/');
    expect(buildExternalAppLinks(app, 'en', '/RelDock')[0]?.guideHref).toBe(
      '/RelDock/en/app/unigetui/',
    );
    expect(buildExternalAppLinks(app, 'zh', '/RelDock/')[0]?.guideHref).toBe(
      '/RelDock/zh/app/unigetui/',
    );
  });
});

describe('buildExternalAppLinks security & validation invariants', () => {
  it('always returns [] when app.trust.frozen === true', () => {
    const frozenApp = makeApp({
      trust: { ...makeApp().trust, frozen: true, freezeReasons: ['ownership-changed'] },
    });
    expect(buildExternalAppLinks(frozenApp, 'zh', '/RelDock/')).toEqual([]);
    expect(buildExternalAppLinksForOs(frozenApp, 'windows', 'zh', '/RelDock/')).toEqual([]);
  });

  it('enforces self-launch exclusion for unigetui, komi-store, and obtainium', () => {
    const unigetuiSelf = makeApp({
      id: 'unigetui',
      repo: 'Devolutions/UniGetUI',
      name: 'UniGetUI',
      platforms: ['windows'],
      ecosystems: { winget: 'MartiCliment.UniGetUI', scoop: 'extras/unigetui' },
    });
    const unigetuiLinks = buildExternalAppLinks(unigetuiSelf, 'zh', '/');
    expect(unigetuiLinks.map((l) => l.id)).toEqual(['komi-store']);

    const komiSelf = makeApp({
      id: 'komi-store',
      repo: 'komi-store/komi-store',
      name: 'Komi Store',
      platforms: ['android', 'windows', 'linux', 'macos'],
      ecosystems: { fdroid: 'zed.rainxch.githubstore' },
    });
    const komiLinks = buildExternalAppLinks(komiSelf, 'zh', '/');
    expect(komiLinks.map((l) => l.id)).toEqual(['obtainium']);

    const obtainiumSelf = makeApp({
      id: 'obtainium',
      repo: 'ImranR98/Obtainium',
      name: 'Obtainium',
      platforms: ['android'],
      ecosystems: { fdroid: 'dev.imranr.obtainium.fdroid' },
    });
    const obtainiumLinks = buildExternalAppLinks(obtainiumSelf, 'zh', '/');
    expect(obtainiumLinks.map((l) => l.id)).toEqual(['komi-store']);
  });

  it('rejects control chars, path traversal, overlong values, oversized URIs, and invalid IDs', () => {
    const badControls = makeApp({
      name: 'Bad\nName',
      repo: 'owner/repo\x00evil',
      ecosystems: {
        winget: 'Bad\rId',
        flathub: 'org.bad\x7f.app',
        fdroid: 'com.bad\t.app',
      },
    });
    expect(buildExternalAppLinks(badControls, 'en', '/')).toEqual([]);

    const badTraversal = makeApp({
      repo: '../etc/passwd',
      ecosystems: { flathub: 'invalid-no-dot' },
      platforms: ['android', 'windows', 'linux'],
    });
    expect(buildExternalAppLinks(badTraversal, 'en', '/')).toEqual([]);

    const dotDotRepo = makeApp({
      repo: 'owner/a..b',
      ecosystems: {},
      platforms: ['windows'],
    });
    expect(buildExternalAppLinks(dotDotRepo, 'en', '/')).toEqual([]);

    const tooLongValue = makeApp({
      ecosystems: { winget: 'A'.repeat(257) },
      platforms: ['macos'],
    });
    expect(buildExternalAppLinks(tooLongValue, 'en', '/')).toEqual([]);

    const tooLongEncodedUri = makeApp({
      name: '测'.repeat(250),
      ecosystems: { winget: 'LocalSend.LocalSend' },
      platforms: ['macos'],
    });
    expect(buildExternalAppLinks(tooLongEncodedUri, 'zh', '/')).toEqual([]);

    const badFlathub = makeApp({
      ecosystems: { flathub: 'org.evil.app/../../x' },
      platforms: ['macos'],
    });
    expect(buildExternalAppLinks(badFlathub, 'en', '/')).toEqual([]);
  });

  it('rejects custom Obtainium builders that emit non-obtainium schemes or throw', () => {
    const app = makeApp({ platforms: ['android'], ecosystems: {} });
    const badScheme = buildExternalAppLinks(app, 'en', '/', {
      buildObtainiumUri: () => 'javascript:alert(1)',
    });
    expect(badScheme.find((l) => l.id === 'obtainium')).toBeUndefined();

    const emptyPayload = buildExternalAppLinks(app, 'en', '/', {
      buildObtainiumUri: () => 'obtainium://app/',
    });
    expect(emptyPayload.find((l) => l.id === 'obtainium')).toBeUndefined();

    const throwing = buildExternalAppLinks(app, 'en', '/', {
      buildObtainiumUri: () => {
        throw new Error('boom');
      },
    });
    expect(throwing.find((l) => l.id === 'obtainium')).toBeUndefined();
  });

  it('filters by OS and groups deterministically while omitting macOS when unsupported', () => {
    const app = makeApp();
    expect(buildExternalAppLinksForOs(app, 'macos', 'zh', '/')).toEqual([]);
    expect(buildExternalAppLinksForOs(app, 'windows', 'zh', '/').map((l) => l.id)).toEqual([
      'unigetui',
      'komi-store',
    ]);
    expect(buildExternalAppLinksForOs(app, 'android', 'zh', '/').map((l) => l.id)).toEqual([
      'obtainium',
      'komi-store',
    ]);
    expect(buildExternalAppLinksForOs(app, 'linux', 'zh', '/').map((l) => l.id)).toEqual([
      'flathub',
      'komi-store',
    ]);

    const grouped = groupExternalAppLinksByOs(buildExternalAppLinks(app, 'zh', '/'));
    expect(grouped.map((g) => g.os)).toEqual(['windows', 'android', 'linux']);
  });
});

describe('resolvePeekModel & AppPeekProSection integration', () => {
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

  it('populates OS-filtered externalLinks in resolvePeekModel and clears them when frozen', () => {
    const app = makeApp();
    const winModel = resolvePeekModel(app, 'windows-x64', 'zh', '/RelDock/');
    expect(winModel.externalLinks.map((l) => l.id)).toEqual(['unigetui', 'komi-store']);
    expect(winModel.externalLinks[0]?.guideHref).toBe('/RelDock/zh/app/unigetui/');

    const macModel = resolvePeekModel(app, 'macos-arm64', 'zh', '/RelDock/');
    expect(macModel.externalLinks).toEqual([]);

    const frozenApp = makeApp({ trust: { ...app.trust, frozen: true } });
    const frozenModel = resolvePeekModel(frozenApp, 'windows-x64', 'zh', '/RelDock/');
    expect(frozenModel.externalLinks).toEqual([]);
  });

  it('renders non-nested launcher and guide links in AppPeekProSection with correct target attributes', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    const app = makeApp();
    const linuxModel = resolvePeekModel(app, 'linux-x64', 'en', '/RelDock/');

    act(() => {
      render(
        h(AppPeekProSection, { model: linuxModel, locale: 'en' }),
        root as unknown as Element,
      );
    });

    expect(root.textContent).toContain('Open in Package Manager');
    expect(root.textContent).toContain('Open in Flathub');
    expect(root.textContent).toContain('Open in Komi Store');
    expect(root.textContent).toContain('Not installed? Get Komi Store on RelDock');

    const anchors = root.findAll((el) => el.localName === 'a');
    for (const anchor of anchors) {
      expect(anchor.findAll((child) => child.localName === 'a')).toHaveLength(0);
    }

    const appstreamLink = anchors.find((a) => a.getAttribute('href')?.startsWith('appstream://'));
    expect(appstreamLink?.getAttribute('target')).toBeNull();

    const komiGuide = anchors.find((a) => a.getAttribute('href') === '/RelDock/en/app/komi-store/');
    expect(komiGuide?.getAttribute('target')).toBeNull();

    const flathubGuide = anchors.find((a) =>
      a.getAttribute('href')?.startsWith('https://flathub.org/apps/'),
    );
    expect(flathubGuide?.getAttribute('target')).toBe('_blank');
    expect(flathubGuide?.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
