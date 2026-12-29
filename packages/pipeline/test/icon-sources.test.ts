import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import type { AppRegistryEntry } from '@reldock/schema';
import {
  ICON_SIZE_PX,
  buildFdroidIconUrl,
  syncResolvedAppIcon,
  type FetchLike,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

async function makeColorPng(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: { width: 128, height: 128, channels: 4, background: { r, g, b, alpha: 1 } },
  })
    .png()
    .toBuffer();
}

function makeEntry(overrides: Partial<AppRegistryEntry> = {}): AppRegistryEntry {
  return {
    id: 'demo-app',
    repo: 'demo/app',
    name: 'Demo App',
    categories: ['utilities'],
    i18n: { en: 'Demo app.', zh: '示例软件。' },
    ...overrides,
  };
}

describe('icon-sources (4-level resolution chain & personal avatar refusal)', () => {
  it('strictly refuses GitHub personal User avatars and falls back to 2-letter fog monogram', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-user-refuse-'));
    tempDirs.push(dir);
    const requestedUrls: string[] = [];

    const mockFetch: FetchLike = async (input) => {
      requestedUrls.push(String(input));
      const png = await makeColorPng(200, 50, 50);
      return new Response(new Uint8Array(png), { status: 200 });
    };

    const res = await syncResolvedAppIcon(
      {
        entry: makeEntry({ id: 'tabby', repo: 'Eugeny/tabby', name: 'Tabby' }),
        repoMeta: {
          ownerType: 'User',
          ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/161476?v=4',
        },
      },
      dir,
      { fetchImpl: mockFetch },
    );

    expect(res.source).toBe('fallback');
    expect(res.origin).toBe('fallback-monogram');
    expect(requestedUrls).toEqual([]);
    const meta = await sharp(readFileSync(res.filePath)).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(ICON_SIZE_PX);
    expect(meta.height).toBe(ICON_SIZE_PX);
  });

  it('prefers Flathub and F-Droid official icons over GitHub Organization avatars', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-eco-prio-'));
    tempDirs.push(dir);
    const flathubPng = await makeColorPng(16, 185, 129);
    const fdroidPng = await makeColorPng(59, 130, 246);
    const requestedUrls: string[] = [];

    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url === 'https://flathub.org/api/v2/appstream/org.localsend.localsend_app') {
        return new Response(
          JSON.stringify({ icon: 'https://dl.flathub.org/media/localsend/icon.png' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url === 'https://dl.flathub.org/media/localsend/icon.png') {
        return new Response(new Uint8Array(flathubPng), { status: 200 });
      }
      if (url === 'https://f-droid.org/repo/dev.imranr.obtainium.fdroid/en-US/icon.png') {
        return new Response(new Uint8Array(fdroidPng), { status: 200 });
      }
      return new Response(null, { status: 404 });
    };

    const flathubRes = await syncResolvedAppIcon(
      {
        entry: makeEntry({
          id: 'localsend',
          name: 'LocalSend',
          ecosystems: {
            flathub: 'org.localsend.localsend_app',
            fdroid: 'org.localsend.localsend_app',
          },
        }),
        repoMeta: {
          ownerType: 'Organization',
          ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/112640262?v=4',
        },
      },
      dir,
      { fetchImpl: mockFetch },
    );
    expect(flathubRes.source).toBe('fetched');
    expect(flathubRes.origin).toBe('flathub');
    expect(requestedUrls.some((u) => u.includes('avatars.githubusercontent.com'))).toBe(false);

    // Personal User repo with F-Droid gets official F-Droid icon (never personal avatar!)
    const fdroidRes = await syncResolvedAppIcon(
      {
        entry: makeEntry({
          id: 'obtainium',
          repo: 'ImranR98/Obtainium',
          name: 'Obtainium',
          ecosystems: { fdroid: 'dev.imranr.obtainium.fdroid' },
        }),
        repoMeta: {
          ownerType: 'User',
          ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/30463115?v=4',
        },
      },
      dir,
      { fetchImpl: mockFetch },
    );
    expect(fdroidRes.source).toBe('fetched');
    expect(fdroidRes.origin).toBe('fdroid');
    expect(requestedUrls.some((u) => u.includes('avatars.githubusercontent.com'))).toBe(false);
  });

  it('uses Priority 1 iconUrl first, warns and cascades on failure, and allows Organization avatar fallback at Priority 3', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-prio-cascade-'));
    tempDirs.push(dir);
    const orgPng = await makeColorPng(99, 102, 241);
    const directPng = await makeColorPng(234, 88, 12);

    const p1Res = await syncResolvedAppIcon(
      {
        entry: makeEntry({
          id: 'powertoys',
          repo: 'microsoft/PowerToys',
          name: 'Microsoft PowerToys',
          iconUrl: 'https://raw.githubusercontent.com/microsoft/PowerToys/main/icon.png',
        }),
        repoMeta: {
          ownerType: 'Organization',
          ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/6154722?v=4',
        },
      },
      dir,
      {
        fetchImpl: async (input) => {
          if (String(input).includes('raw.githubusercontent.com')) {
            return new Response(new Uint8Array(directPng), { status: 200 });
          }
          return new Response(null, { status: 404 });
        },
      },
    );
    expect(p1Res.origin).toBe('icon-url');
    expect(p1Res.warnings).toBeUndefined();

    // When iconUrl 404s and Flathub 500s, cascades cleanly to Organization avatar with warnings!
    const cascadeRes = await syncResolvedAppIcon(
      {
        entry: makeEntry({
          id: 'syncthing',
          repo: 'syncthing/syncthing',
          name: 'Syncthing',
          iconUrl: 'https://raw.githubusercontent.com/syncthing/syncthing/main/missing.png',
          ecosystems: { flathub: 'me.kozec.syncthingtk' },
        }),
        repoMeta: {
          ownerType: 'Organization',
          ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/7301134?v=4',
        },
      },
      dir,
      {
        fetchImpl: async (input) => {
          const url = String(input);
          if (url.includes('avatars.githubusercontent.com')) {
            return new Response(new Uint8Array(orgPng), { status: 200 });
          }
          if (url.includes('flathub.org')) return new Response(null, { status: 500 });
          return new Response(null, { status: 404 });
        },
      },
    );
    expect(cascadeRes.source).toBe('fetched');
    expect(cascadeRes.origin).toBe('org-avatar');
    expect(cascadeRes.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('icon[icon-url] degraded'),
        expect.stringContaining('icon[flathub] degraded'),
      ]),
    );
  });

  it('aborts hung upstream icon sources within timeout and degrades cleanly without blocking sync', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-timeout-'));
    tempDirs.push(dir);

    const hangingFetch: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
          return;
        }
        signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });

    const started = performance.now();
    const res = await syncResolvedAppIcon(
      {
        entry: makeEntry({
          id: 'slow-app',
          name: 'Slow App',
          ecosystems: { flathub: 'org.example.Slow', fdroid: 'org.example.slow' },
        }),
        repoMeta: {
          ownerType: 'User',
          ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
        },
      },
      dir,
      { fetchImpl: hangingFetch, timeoutMs: 30 },
    );
    const elapsedMs = performance.now() - started;

    expect(elapsedMs).toBeLessThan(1_000);
    expect(res.source).toBe('fallback');
    expect(res.origin).toBe('fallback-monogram');
    expect(res.warnings).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/icon\[flathub\].*timeout/i),
        expect.stringMatching(/icon\[fdroid\].*timeout/i),
      ]),
    );
  });

  it('rejects disallowed hosts from Flathub API and unsafe F-Droid package IDs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-host-block-'));
    tempDirs.push(dir);

    expect(buildFdroidIconUrl('../etc/passwd')).toBeNull();
    expect(buildFdroidIconUrl('org.localsend.localsend_app')).toBe(
      'https://f-droid.org/repo/org.localsend.localsend_app/en-US/icon.png',
    );

    const res = await syncResolvedAppIcon(
      {
        entry: makeEntry({
          id: 'evil-flathub',
          name: 'Evil Flathub',
          ecosystems: { flathub: 'org.example.Evil' },
        }),
        repoMeta: {
          ownerType: 'User',
          ownerAvatarUrl: 'https://avatars.githubusercontent.com/u/2?v=4',
        },
      },
      dir,
      {
        fetchImpl: async () =>
          new Response(JSON.stringify({ icon: 'https://evil.example/tracker.png' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      },
    );

    expect(res.source).toBe('fallback');
    expect(res.origin).toBe('fallback-monogram');
    expect(res.warnings).toEqual(
      expect.arrayContaining([expect.stringMatching(/not on allowlist/i)]),
    );
  });
});
