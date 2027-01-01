import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import {
  buildIosDismissedKey,
  buildSwRegistrationUrl,
  buildSwScope,
  isIosSafariUserAgent,
  isStandaloneDisplayMode,
} from '../src/islands/pwa-client';
import { buildManifestObject, GET as getManifest } from '../src/pages/manifest.webmanifest';
import { buildServiceWorkerSource, GET as getSw } from '../src/pages/sw.js';

interface MockCache {
  store: Map<string, Response>;
  addAll: ReturnType<typeof vi.fn>;
  add: ReturnType<typeof vi.fn>;
  put: ReturnType<typeof vi.fn>;
  match: ReturnType<typeof vi.fn>;
}

interface SwHarness {
  listeners: Map<string, Array<(event: unknown) => void>>;
  cacheMap: Map<string, MockCache>;
  fetchMock: ReturnType<typeof vi.fn>;
  skipWaiting: ReturnType<typeof vi.fn>;
  claim: ReturnType<typeof vi.fn>;
  deleteCache: ReturnType<typeof vi.fn>;
}

function createMockCache(initialEntries: Array<[string, Response]> = []): MockCache {
  const store = new Map<string, Response>(initialEntries);
  const toKey = (req: string | { url: string }) => (typeof req === 'string' ? req : req.url);
  const cache: MockCache = {
    store,
    addAll: vi.fn(async (urls: string[]) => {
      for (const u of urls) {
        const full = new URL(u, 'https://beingnoability.github.io').toString();
        store.set(full, new Response(`precached:${u}`, { status: 200 }));
      }
    }),
    add: vi.fn(async (u: string) => {
      const full = new URL(u, 'https://beingnoability.github.io').toString();
      store.set(full, new Response(`precached:${u}`, { status: 200 }));
    }),
    put: vi.fn(async (req: string | { url: string }, res: Response) => {
      store.set(toKey(req), res);
    }),
    match: vi.fn(async (req: string | { url: string }) => {
      const key = toKey(req);
      return store.get(key) ?? store.get(new URL(key, 'https://beingnoability.github.io').toString());
    }),
  };
  return cache;
}

function loadServiceWorkerInVm(source: string, initialCaches: Record<string, Array<[string, Response]>> = {}): SwHarness {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const cacheMap = new Map<string, MockCache>();
  for (const [name, entries] of Object.entries(initialCaches)) {
    cacheMap.set(name, createMockCache(entries));
  }

  const fetchMock = vi.fn();
  const skipWaiting = vi.fn(async () => undefined);
  const claim = vi.fn(async () => undefined);
  const deleteCache = vi.fn(async (key: string) => cacheMap.delete(key));

  const cachesApi = {
    open: vi.fn(async (name: string) => {
      let cache = cacheMap.get(name);
      if (!cache) {
        cache = createMockCache();
        cacheMap.set(name, cache);
      }
      return cache;
    }),
    keys: vi.fn(async () => Array.from(cacheMap.keys())),
    delete: deleteCache,
  };

  const selfObj = {
    location: { origin: 'https://beingnoability.github.io' },
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    skipWaiting,
    clients: { claim },
  };

  const context = vm.createContext({
    self: selfObj,
    caches: cachesApi,
    fetch: fetchMock,
    URL,
    Response,
    Promise,
    Set,
  });

  const script = new vm.Script(source, { filename: 'sw.js' });
  script.runInContext(context);

  return { listeners, cacheMap, fetchMock, skipWaiting, claim, deleteCache };
}

describe('buildServiceWorkerSource', () => {
  it('generates valid, concise (<85 lines), zero-dep SW for root and subpath bases', () => {
    const rootSw = buildServiceWorkerSource('/', 'reldock');
    const subpathSw = buildServiceWorkerSource('/RelDock/', 'reldock');

    for (const src of [rootSw, subpathSw]) {
      const lines = src.trimEnd().split('\n');
      expect(lines.length).toBeLessThan(85);
      expect(src).not.toMatch(/workbox|importScripts|\beval\b|new Function/i);
      expect(() => new vm.Script(src, { filename: 'sw.js' })).not.toThrow();
    }

    expect(rootSw).toContain('const BASE = "/";');
    expect(rootSw).toContain('const CACHE_PREFIX = "reldock:pwa-";');
    expect(rootSw).toContain('CACHE_PREFIX + "v2"');
    expect(subpathSw).toContain('const BASE = "/RelDock/";');
    expect(subpathSw).toContain('const CACHE_PREFIX = "reldock:pwa-";');
    expect(subpathSw).toContain('BASE + "api/v1/"');
    expect(subpathSw).toContain('BASE + "_astro/"');
    expect(subpathSw).toContain('BASE + "icons/"');
    expect(subpathSw).toContain('staleWhileRevalidate');
    expect(subpathSw).not.toContain('/app/');
  });

  it('precaches minimal shell in v2, sweeps v1 & v0 only under CACHE_PREFIX, and enforces NF/CF/SWR strategies', async () => {
    const source = buildServiceWorkerSource('/RelDock/', 'RelDock');
    const harness = loadServiceWorkerInVm(source, {
      'RelDock:pwa-v0': [],
      'RelDock:pwa-v1': [
        [
          'https://beingnoability.github.io/RelDock/icons/stale.webp',
          new Response('stale-v1-icon', { status: 200 }),
        ],
      ],
      'other-repo:pwa-v1': [],
      'unrelated-origin-cache': [],
    });

    // 1. install: precaches minimal shell into v2 and calls skipWaiting
    const installWaits: Promise<unknown>[] = [];
    for (const fn of harness.listeners.get('install') ?? []) {
      fn({ waitUntil: (p: Promise<unknown>) => installWaits.push(p) });
    }
    await Promise.all(installWaits);
    expect(harness.skipWaiting).toHaveBeenCalledTimes(1);
    const activeCache = harness.cacheMap.get('RelDock:pwa-v2');
    expect(activeCache).toBeDefined();
    const precachedKeys = Array.from(activeCache?.store.keys() ?? []);
    expect(precachedKeys).toEqual([
      'https://beingnoability.github.io/RelDock/zh/',
      'https://beingnoability.github.io/RelDock/en/',
      'https://beingnoability.github.io/RelDock/zh/stack/',
      'https://beingnoability.github.io/RelDock/en/stack/',
      'https://beingnoability.github.io/RelDock/boot.js',
      'https://beingnoability.github.io/RelDock/manifest.webmanifest',
      'https://beingnoability.github.io/RelDock/icon.svg',
    ]);

    // 2. activate: removes RelDock:pwa-v0 & RelDock:pwa-v1, preserves other-repo caches, claims clients
    const activateWaits: Promise<unknown>[] = [];
    for (const fn of harness.listeners.get('activate') ?? []) {
      fn({ waitUntil: (p: Promise<unknown>) => activateWaits.push(p) });
    }
    await Promise.all(activateWaits);
    expect(harness.deleteCache).toHaveBeenCalledTimes(2);
    expect(harness.deleteCache).toHaveBeenCalledWith('RelDock:pwa-v0');
    expect(harness.deleteCache).toHaveBeenCalledWith('RelDock:pwa-v1');
    expect(harness.cacheMap.has('RelDock:pwa-v1')).toBe(false);
    expect(harness.cacheMap.has('other-repo:pwa-v1')).toBe(true);
    expect(harness.cacheMap.has('unrelated-origin-cache')).toBe(true);
    expect(harness.claim).toHaveBeenCalledTimes(1);

    const dispatchFetch = (req: { method: string; url: string; mode?: string }) => {
      let responded: Promise<Response> | null = null;
      const waits: Promise<unknown>[] = [];
      for (const fn of harness.listeners.get('fetch') ?? []) {
        fn({
          request: req,
          respondWith: (p: Promise<Response>) => {
            responded = p;
          },
          waitUntil: (p: Promise<unknown>) => {
            waits.push(p);
          },
        });
      }
      return { responded, waits };
    };

    // 3. api/v1/latest-versions.json -> strict Network-First (online fresh, offline fallback)
    const radarUrl = 'https://beingnoability.github.io/RelDock/api/v1/latest-versions.json';
    harness.fetchMock.mockResolvedValueOnce(new Response('{"v":2}', { status: 200 }));
    const onlineRadar = await dispatchFetch({ method: 'GET', url: radarUrl, mode: 'cors' }).responded;
    expect(onlineRadar).not.toBeNull();
    expect(await onlineRadar?.text()).toBe('{"v":2}');

    harness.fetchMock.mockRejectedValueOnce(new Error('offline'));
    const offlineRadar = await dispatchFetch({ method: 'GET', url: radarUrl, mode: 'cors' }).responded;
    expect(await offlineRadar?.text()).toBe('{"v":2}');

    // 4. Navigation to /RelDock/zh/stack/ -> Network-First with offline fallback to precached shell
    const stackUrl = 'https://beingnoability.github.io/RelDock/zh/stack/';
    harness.fetchMock.mockRejectedValueOnce(new Error('offline'));
    const offlineStack = await dispatchFetch({ method: 'GET', url: stackUrl, mode: 'navigate' }).responded;
    expect(await offlineStack?.text()).toBe('precached:/RelDock/zh/stack/');

    // 5. _astro/ -> Cache-First (second request skips network)
    const assetUrl = 'https://beingnoability.github.io/RelDock/_astro/app.hash.js';
    harness.fetchMock.mockResolvedValueOnce(new Response('console.log(1)', { status: 200 }));
    const firstAsset = await dispatchFetch({ method: 'GET', url: assetUrl, mode: 'no-cors' }).responded;
    expect(await firstAsset?.text()).toBe('console.log(1)');
    const fetchCountAfterFirst = harness.fetchMock.mock.calls.length;
    const secondAsset = await dispatchFetch({ method: 'GET', url: assetUrl, mode: 'no-cors' }).responded;
    expect(await secondAsset?.text()).toBe('console.log(1)');
    expect(harness.fetchMock.mock.calls.length).toBe(fetchCountAfterFirst);

    // 6. icons/ -> Stale-While-Revalidate (returns cached immediately, revalidates via waitUntil)
    const iconUrl = 'https://beingnoability.github.io/RelDock/icons/localsend.webp';
    harness.fetchMock.mockResolvedValueOnce(new Response('icon-v1', { status: 200 }));
    const firstIconCall = dispatchFetch({ method: 'GET', url: iconUrl, mode: 'no-cors' });
    expect(firstIconCall.waits).toHaveLength(1);
    expect(await (await firstIconCall.responded)?.text()).toBe('icon-v1');
    await Promise.all(firstIconCall.waits);

    let resolveBgIcon!: (res: Response) => void;
    harness.fetchMock.mockImplementationOnce(
      () => new Promise<Response>((resolve) => { resolveBgIcon = resolve; }),
    );
    const secondIconCall = dispatchFetch({ method: 'GET', url: iconUrl, mode: 'no-cors' });
    expect(secondIconCall.waits).toHaveLength(1);
    // Returns cached icon-v1 immediately before background fetch resolves
    expect(await (await secondIconCall.responded)?.text()).toBe('icon-v1');
    resolveBgIcon(new Response('icon-v2', { status: 200 }));
    await Promise.all(secondIconCall.waits);

    // Next request serves revalidated icon-v2, and offline background failure stays silent
    harness.fetchMock.mockRejectedValueOnce(new Error('offline'));
    const thirdIconCall = dispatchFetch({ method: 'GET', url: iconUrl, mode: 'no-cors' });
    expect(await (await thirdIconCall.responded)?.text()).toBe('icon-v2');
    await Promise.all(thirdIconCall.waits);

    // Cold miss offline on icons/ returns 503 Offline
    const missingIconUrl = 'https://beingnoability.github.io/RelDock/icons/uncached.webp';
    harness.fetchMock.mockRejectedValueOnce(new Error('offline'));
    const coldOfflineCall = dispatchFetch({ method: 'GET', url: missingIconUrl, mode: 'no-cors' });
    const coldOfflineRes = await coldOfflineCall.responded;
    expect(coldOfflineRes?.status).toBe(503);
    await Promise.all(coldOfflineCall.waits);

    // 7. STATIC (boot.js & manifest.webmanifest) -> Stale-While-Revalidate via waitUntil
    for (const [staticUrl, precachedBody, updatedBody] of [
      ['https://beingnoability.github.io/RelDock/boot.js', 'precached:/RelDock/boot.js', 'boot-v2'],
      [
        'https://beingnoability.github.io/RelDock/manifest.webmanifest',
        'precached:/RelDock/manifest.webmanifest',
        '{"name":"RelDock v2"}',
      ],
    ] as const) {
      harness.fetchMock.mockResolvedValueOnce(new Response(updatedBody, { status: 200 }));
      const firstStatic = dispatchFetch({ method: 'GET', url: staticUrl, mode: 'same-origin' });
      expect(firstStatic.waits).toHaveLength(1);
      expect(await (await firstStatic.responded)?.text()).toBe(precachedBody);
      await Promise.all(firstStatic.waits);

      harness.fetchMock.mockRejectedValueOnce(new Error('offline'));
      const secondStatic = dispatchFetch({ method: 'GET', url: staticUrl, mode: 'same-origin' });
      expect(await (await secondStatic.responded)?.text()).toBe(updatedBody);
      await Promise.all(secondStatic.waits);
    }

    // 8. Unrelated subpath, cross-origin, non-GET, and sw.js itself -> NOT intercepted
    expect(
      dispatchFetch({ method: 'GET', url: 'https://beingnoability.github.io/other/zh/', mode: 'navigate' }).responded,
    ).toBeNull();
    expect(
      dispatchFetch({ method: 'GET', url: 'https://beingnoability.github.io/RelDock2/zh/', mode: 'navigate' }).responded,
    ).toBeNull();
    expect(
      dispatchFetch({ method: 'GET', url: 'https://github.com/localsend/localsend', mode: 'cors' }).responded,
    ).toBeNull();
    expect(
      dispatchFetch({ method: 'POST', url: radarUrl, mode: 'cors' }).responded,
    ).toBeNull();
    expect(
      dispatchFetch({ method: 'GET', url: 'https://beingnoability.github.io/RelDock/sw.js', mode: 'same-origin' }).responded,
    ).toBeNull();
  });

  it('GET endpoint returns JavaScript content-type header', async () => {
    const res = await getSw({} as Parameters<typeof getSw>[0]);
    expect(res.headers.get('Content-Type')).toBe('application/javascript; charset=utf-8');
    const body = await res.text();
    expect(body).toContain('const BASE = ');
    expect(body).toContain(':pwa-');
  });
});

describe('manifest.webmanifest builder', () => {
  it('builds root-scoped manifest with id and 2 shortcuts', () => {
    const manifest = buildManifestObject('/');
    expect(manifest.id).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.start_url).toBe('/zh/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.shortcuts).toHaveLength(2);
    expect(manifest.shortcuts[0]?.url).toBe('/zh/stack/');
    expect(manifest.shortcuts[0]?.icons[0]?.src).toBe('/icon-192.png');
    expect(manifest.shortcuts[1]?.url).toBe('/zh/');
    expect(manifest.shortcuts[1]?.icons[0]?.src).toBe('/icon-192.png');
  });

  it('builds subpath-scoped manifest for /RelDock/ without root path leaks', () => {
    const manifest = buildManifestObject('/RelDock/');
    expect(manifest.id).toBe('/RelDock/');
    expect(manifest.scope).toBe('/RelDock/');
    expect(manifest.start_url).toBe('/RelDock/zh/');
    for (const icon of manifest.icons) {
      expect(icon.src.startsWith('/RelDock/')).toBe(true);
    }
    expect(manifest.shortcuts).toHaveLength(2);
    expect(manifest.shortcuts[0]?.url).toBe('/RelDock/zh/stack/');
    expect(manifest.shortcuts[1]?.url).toBe('/RelDock/zh/');
    for (const shortcut of manifest.shortcuts) {
      expect(shortcut.url.startsWith('/RelDock/')).toBe(true);
      expect(shortcut.icons[0]?.src).toBe('/RelDock/icon-192.png');
    }
  });

  it('GET endpoint returns manifest+json response', async () => {
    const res = await getManifest({} as Parameters<typeof getManifest>[0]);
    expect(res.headers.get('Content-Type')).toBe('application/manifest+json; charset=utf-8');
    const parsed = JSON.parse(await res.text()) as { scope: string; shortcuts: unknown[] };
    expect(parsed.scope).toBe('/');
    expect(parsed.shortcuts).toHaveLength(2);
  });
});

describe('pwa-client pure helpers', () => {
  it('detects iOS / iPadOS Safari while rejecting non-Safari iOS, Android, and Desktop UAs', () => {
    const iphoneSafari =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
    const ipadSafari =
      'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
    const macOrIpadOsSafari =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
    const iphoneChrome =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1';
    const iphoneFirefox =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/126.0 Mobile/15E148 Safari/605.1.15';
    const iphoneWebView =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
    const androidChrome =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';
    const windowsChrome =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

    expect(isIosSafariUserAgent(iphoneSafari, 5)).toBe(true);
    expect(isIosSafariUserAgent(ipadSafari, 5)).toBe(true);
    expect(isIosSafariUserAgent(macOrIpadOsSafari, 5)).toBe(true);
    expect(isIosSafariUserAgent(macOrIpadOsSafari, 0)).toBe(false);
    expect(isIosSafariUserAgent(iphoneChrome, 5)).toBe(false);
    expect(isIosSafariUserAgent(iphoneFirefox, 5)).toBe(false);
    expect(isIosSafariUserAgent(iphoneWebView, 5)).toBe(false);
    expect(isIosSafariUserAgent(androidChrome, 5)).toBe(false);
    expect(isIosSafariUserAgent(windowsChrome, 0)).toBe(false);
    expect(isIosSafariUserAgent('', 0)).toBe(false);
  });

  it('resolves subpath-safe SW script URL, scope, and iOS dismissed storage key', () => {
    expect(buildSwRegistrationUrl('/')).toBe('/sw.js');
    expect(buildSwScope('/')).toBe('/');
    expect(buildSwRegistrationUrl('/RelDock/')).toBe('/RelDock/sw.js');
    expect(buildSwScope('/RelDock/')).toBe('/RelDock/');
    expect(buildSwRegistrationUrl('/RelDock')).toBe('/RelDock/sw.js');
    expect(buildSwScope('/RelDock')).toBe('/RelDock/');
    expect(buildSwRegistrationUrl('')).toBe('/sw.js');
    expect(buildIosDismissedKey('reldock')).toBe('reldock:pwa-ios-dismissed');
    expect(buildIosDismissedKey('RelDock')).toBe('RelDock:pwa-ios-dismissed');
    expect(buildIosDismissedKey('  ')).toBe('reldock:pwa-ios-dismissed');
  });

  it('detects standalone display mode via matchMedia or Safari navigator.standalone', () => {
    expect(isStandaloneDisplayMode(() => ({ matches: true }), false)).toBe(true);
    expect(isStandaloneDisplayMode(() => ({ matches: false }), true)).toBe(true);
    expect(isStandaloneDisplayMode(() => ({ matches: false }), false)).toBe(false);
    expect(isStandaloneDisplayMode(undefined, undefined)).toBe(false);
  });
});
