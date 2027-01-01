import type { AppEntity, ReleaseAssetMatch } from '@reldock/schema';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMessages } from '../src/i18n';
import { formatAssetTrustScopeNote, formatCrossRegistrySummary } from '../src/i18n/trust-scope';
import { AppPeekProSection } from '../src/islands/AppPeekProSection';
import { buildDetailPageModel } from '../src/lib/detail-view';
import { resolvePeekModel, type PeekViewModel } from '../src/lib/peek-client';
import { buildPlatformDownloadRows } from '../src/lib/platform-downloads';
import { resolveAssetTrustScope } from '../src/lib/trust-scope';

const MAC_SHA = 'a'.repeat(64);
const WIN_SHA = 'b'.repeat(64);
const LINUX_X64_SHA = 'c'.repeat(64);
const LINUX_ARM_SHA = 'd'.repeat(64);

function makeAsset(overrides: Partial<ReleaseAssetMatch> = {}): ReleaseAssetMatch {
  return {
    name: 'Demo-1.0.0-arm64.dmg',
    downloadUrl: 'https://github.com/demo/app/releases/download/v1.0.0/Demo-1.0.0-arm64.dmg',
    size: 20_000_000,
    os: 'macos',
    arch: 'arm64',
    format: 'dmg',
    installMode: 'installer',
    score: 0.95,
    recommended: true,
    matchedBy: 'heuristic',
    sha256: MAC_SHA,
    reasons: [],
    ...overrides,
  };
}

function makeApp(overrides: Partial<AppEntity> = {}): AppEntity {
  const macArm = makeAsset();
  const winX64 = makeAsset({
    name: 'Demo-1.0.0-win-x64.exe',
    downloadUrl: 'https://github.com/demo/app/releases/download/v1.0.0/Demo-1.0.0-win-x64.exe',
    os: 'windows',
    arch: 'x64',
    format: 'exe',
    sha256: WIN_SHA,
  });
  const linuxX64 = makeAsset({
    name: 'Demo-1.0.0-x86_64.AppImage',
    downloadUrl: 'https://github.com/demo/app/releases/download/v1.0.0/Demo-1.0.0-x86_64.AppImage',
    os: 'linux',
    arch: 'x64',
    format: 'appimage',
    installMode: 'portable',
    sha256: LINUX_X64_SHA,
  });
  const linuxArm = makeAsset({
    name: 'Demo-1.0.0-arm64.AppImage',
    downloadUrl: 'https://github.com/demo/app/releases/download/v1.0.0/Demo-1.0.0-arm64.AppImage',
    os: 'linux',
    arch: 'arm64',
    format: 'appimage',
    installMode: 'portable',
    sha256: LINUX_ARM_SHA,
  });

  return {
    schemaVersion: 1,
    id: 'demo-app',
    repo: 'demo/app',
    repoDatabaseId: 1001,
    ownerId: 2002,
    name: 'Demo App',
    categories: ['productivity'],
    i18n: { zh: '演示软件。', en: 'Demo app.' },
    license: { spdxId: 'MIT', osiApproved: true },
    iconPath: 'icons/demo-app.webp',
    platforms: ['macos', 'windows', 'linux'],
    ecosystems: { homebrewCask: 'demo-app', scoop: 'extras/demo-app' },
    notes: {},
    release: {
      tag: 'v1.0.0',
      publishedAt: '2026-12-20T00:00:00Z',
      htmlUrl: 'https://github.com/demo/app/releases/tag/v1.0.0',
      prerelease: false,
    },
    assets: [macArm, winX64, linuxX64, linuxArm],
    assetGroups: [
      { os: 'macos', arch: 'arm64', recommended: macArm, alternatives: [] },
      { os: 'windows', arch: 'x64', recommended: winX64, alternatives: [] },
      { os: 'linux', arch: 'x64', recommended: linuxX64, alternatives: [] },
      { os: 'linux', arch: 'arm64', recommended: linuxArm, alternatives: [] },
    ],
    trust: {
      tier: 'A',
      label: 'cross-registry-verified',
      repoPinned: true,
      hasDigest: true,
      immutableRelease: false,
      hasAttestation: false,
      flathubVerified: false,
      fdroidListed: false,
      crossRegistry: [
        {
          source: 'homebrew-cask',
          status: 'verified',
          upstreamVersion: '1.0.0',
          upstreamSha256: MAC_SHA,
          verifiedAssetNames: ['Demo-1.0.0-arm64.dmg'],
          verifiedPlatforms: ['macos'],
        },
      ],
      frozen: false,
      freezeReasons: [],
    },
    syncedAt: '2026-12-29T00:00:00Z',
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
    if (idx >= 0) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  addEventListener(): void {}
  removeEventListener(): void {}
}

function setupMockDocument(): MockElement {
  const root = new MockElement('div');
  vi.stubGlobal('document', {
    createElement: (tag: string) => new MockElement(tag),
    createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    createTextNode: (text: string) => new MockText(text),
    createDocumentFragment: () => new MockElement('#fragment'),
  });
  return root;
}

describe('v2.9.2 honest trust scope & wording', () => {
  it('uses release-level verifiedSimple copy in both zh and en', () => {
    expect(getMessages('zh').trust.verifiedSimple).toBe('官方发布 · 已核对');
    expect(getMessages('en').trust.verifiedSimple).toBe('Verified release');
  });

  it('matches exact verifiedAssetNames, backward-compat SHA, Tier A other-platform, and non-Tier A', () => {
    const app = makeApp();
    const macAsset = app.assetGroups[0]!.recommended!;
    const linuxAsset = app.assetGroups[2]!.recommended!;

    // 1. Exact verifiedAssetNames match
    const macScope = resolveAssetTrustScope(app, macAsset);
    expect(macScope).toEqual({ kind: 'asset-verified', sources: ['homebrew-cask'] });
    expect(formatAssetTrustScopeNote(macScope, 'zh')).toBe(
      '本安装包已跨源核对一致（Homebrew Cask）',
    );
    expect(formatAssetTrustScopeNote(macScope, 'en')).toBe(
      'This file verified via Homebrew Cask',
    );

    // 2. Tier A release where another platform was verified (Linux asset on Homebrew-only app)
    const linuxScope = resolveAssetTrustScope(app, linuxAsset);
    expect(linuxScope).toEqual({ kind: 'other-asset-verified', platforms: ['macos'] });
    expect(formatAssetTrustScopeNote(linuxScope, 'zh')).toBe(
      '同发布 Mac 包已跨源核对；当前文件为官方直发',
    );
    expect(formatAssetTrustScopeNote(linuxScope, 'en')).toBe(
      'Mac package verified in this release; this file is direct from source',
    );

    // 3. Backward-compat snapshot lacking verifiedAssetNames & verifiedPlatforms (falls back to SHA + source OS)
    const legacyApp = makeApp({
      trust: {
        ...app.trust,
        crossRegistry: [
          {
            source: 'scoop',
            status: 'verified',
            upstreamVersion: '1.0.0',
            upstreamSha256: WIN_SHA.toUpperCase(),
          },
        ],
      },
    });
    const winAsset = legacyApp.assetGroups[1]!.recommended!;
    expect(resolveAssetTrustScope(legacyApp, winAsset)).toEqual({
      kind: 'asset-verified',
      sources: ['scoop'],
    });
    expect(resolveAssetTrustScope(legacyApp, linuxAsset)).toEqual({
      kind: 'other-asset-verified',
      platforms: ['windows'],
    });

    // 4. Non-Tier A returns none
    const tierBApp = makeApp({
      trust: {
        ...app.trust,
        tier: 'B',
        label: 'provenance-verified',
        crossRegistry: [{ source: 'homebrew-cask', status: 'pending' }],
      },
    });
    expect(resolveAssetTrustScope(tierBApp, macAsset)).toEqual({ kind: 'none' });
    expect(formatAssetTrustScopeNote({ kind: 'none' }, 'en')).toBeNull();
  });

  it('annotates platform coverage in formatCrossRegistrySummary and detail page model', () => {
    const app = makeApp();
    expect(formatCrossRegistrySummary(app.trust.crossRegistry, 'zh')).toBe(
      'homebrew-cask: 已核对一致 (Mac, 1.0.0)',
    );
    expect(formatCrossRegistrySummary(app.trust.crossRegistry, 'en')).toBe(
      'homebrew-cask: Verified match (Mac, 1.0.0)',
    );
    expect(
      formatCrossRegistrySummary([{ source: 'homebrew-cask', status: 'verified' }], 'zh'),
    ).toBe('homebrew-cask: 已核对一致 (Mac)');

    const detailModel = buildDetailPageModel(app, 'zh');
    const macRow = detailModel.checksumRows.find((r) => r.targetsAttr.includes('macos-arm64'));
    const linuxRow = detailModel.checksumRows.find((r) => r.targetsAttr.includes('linux-x64'));
    expect(macRow?.trustScopeNote).toBe('本安装包已跨源核对一致（Homebrew Cask）');
    expect(linuxRow?.trustScopeNote).toBe('同发布 Mac 包已跨源核对；当前文件为官方直发');
    const crossRow = detailModel.techRows.find(
      (r) => r.label === getMessages('zh').detail.fieldCrossRegistry,
    );
    expect(crossRow?.value).toBe('homebrew-cask: 已核对一致 (Mac, 1.0.0)');
  });
});

describe('v2.9.2 Linux (ARM64) reachability in buildPlatformDownloadRows', () => {
  it('appends Linux (ARM64) row with empty matchTargets when native linux/arm64 group exists', () => {
    const app = makeApp();
    const zhRows = buildPlatformDownloadRows(app, 'zh');
    const linuxArmZh = zhRows.find((r) => r.target === 'linux-arm64');
    expect(linuxArmZh).toBeDefined();
    expect(linuxArmZh?.matchTargets).toEqual([]);
    expect(linuxArmZh?.label).toBe('Linux（ARM64）');
    expect(linuxArmZh?.proTag).toBe('arm64');
    expect(linuxArmZh?.formatLabel).toBe('.AppImage');
    expect(linuxArmZh?.isCompatFallback).toBe(false);

    const enRows = buildPlatformDownloadRows(app, 'en');
    const linuxArmEn = enRows.find((r) => r.target === 'linux-arm64');
    expect(linuxArmEn?.label).toBe('Linux (ARM64)');
  });

  it('omits Linux (ARM64) when absent or when URL duplicates existing Linux row', () => {
    const app = makeApp();
    const noArmApp = makeApp({
      assetGroups: app.assetGroups.filter((g) => !(g.os === 'linux' && g.arch === 'arm64')),
    });
    expect(buildPlatformDownloadRows(noArmApp, 'en').some((r) => r.target === 'linux-arm64')).toBe(
      false,
    );

    const sharedLinuxAsset = app.assetGroups[2]!.recommended!;
    const dupUrlApp = makeApp({
      assetGroups: [
        ...app.assetGroups.filter((g) => !(g.os === 'linux' && g.arch === 'arm64')),
        { os: 'linux', arch: 'arm64', recommended: sharedLinuxAsset, alternatives: [] },
      ],
    });
    expect(buildPlatformDownloadRows(dupUrlApp, 'en').some((r) => r.target === 'linux-arm64')).toBe(
      false,
    );
  });
});

describe('v2.9.2 AppPeekProSection asset trust scope rendering', () => {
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

  it('renders asset-verified and other-asset-verified scope notes and hides them when frozen', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    const app = makeApp();

    const macModel = resolvePeekModel(app, 'macos-arm64', 'en', '/RelDock/');
    expect(macModel.assetTrustScopeNote).toBe('This file verified via Homebrew Cask');
    act(() => {
      render(h(AppPeekProSection, { model: macModel, locale: 'en' }), root as unknown as Element);
    });
    expect(root.textContent).toContain('This file verified via Homebrew Cask');

    const linuxModel = resolvePeekModel(app, 'linux-x64', 'zh', '/RelDock/');
    expect(linuxModel.assetTrustScopeNote).toBe('同发布 Mac 包已跨源核对；当前文件为官方直发');
    act(() => {
      render(h(AppPeekProSection, { model: linuxModel, locale: 'zh' }), root as unknown as Element);
    });
    expect(root.textContent).toContain('同发布 Mac 包已跨源核对；当前文件为官方直发');

    const frozenApp = makeApp({ trust: { ...app.trust, frozen: true } });
    const frozenModel = resolvePeekModel(frozenApp, 'macos-arm64', 'en', '/RelDock/');
    expect(frozenModel.assetTrustScopeNote).toBeNull();
    const tamperedFrozen: PeekViewModel = {
      ...frozenModel,
      frozen: true,
      assetTrustScopeNote: 'This file verified via Homebrew Cask',
    };
    act(() => {
      render(
        h(AppPeekProSection, { model: tamperedFrozen, locale: 'en' }),
        root as unknown as Element,
      );
    });
    expect(root.textContent).not.toContain('This file verified via Homebrew Cask');
  });
});
