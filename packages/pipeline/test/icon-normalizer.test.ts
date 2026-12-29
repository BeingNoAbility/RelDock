import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ICON_SIZE_PX,
  isAllowedIconUrl,
  looksLikeUnsafeSvg,
  normalizeBufferToWebp,
  renderFallbackIconWebp,
  syncAppIcon,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('icon-normalizer (96x96 WebP + SVG XSS strip + Squircle fallback)', () => {
  it('converts fetched GitHub avatar PNG into exact 96x96 WebP', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-icon-'));
    tempDirs.push(dir);

    const pngBuf = await sharp({
      create: { width: 160, height: 120, channels: 4, background: { r: 47, g: 93, b: 138, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const result = await syncAppIcon(
      'localsend',
      'LocalSend',
      'https://avatars.githubusercontent.com/u/112640262?v=4',
      dir,
      {
        fetchImpl: async () => new Response(new Uint8Array(pngBuf), { status: 200 }),
      },
    );

    expect(result.source).toBe('fetched');
    expect(result.iconPath).toBe('icons/localsend.webp');
    const written = readFileSync(result.filePath);
    const meta = await sharp(written).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(ICON_SIZE_PX);
    expect(meta.height).toBe(ICON_SIZE_PX);
  });

  it('rejects scripted SVGs and untrusted hosts, falling back to deterministic 96x96 Squircle WebP', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-icon-fb-'));
    tempDirs.push(dir);

    const maliciousSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="96" height="96"/></svg>',
      'utf8',
    );
    await expect(normalizeBufferToWebp(maliciousSvg)).rejects.toThrow(/unsafe/i);

    expect(isAllowedIconUrl('https://evil.example/logo.png')).toBe(false);
    expect(isAllowedIconUrl('https://avatars.githubusercontent.com/u/1?v=4')).toBe(true);

    const fallbackResult = await syncAppIcon(
      'keepassxc',
      'KeePassXC',
      'https://evil.example/logo.png',
      dir,
    );
    expect(fallbackResult.source).toBe('fallback');
    const meta = await sharp(readFileSync(fallbackResult.filePath)).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(96);
    expect(meta.height).toBe(96);

    const det1 = await renderFallbackIconWebp('keepassxc', 'KeePassXC');
    const det2 = await renderFallbackIconWebp('keepassxc', 'KeePassXC');
    expect(det1.equals(det2)).toBe(true);
  });

  it('scans full buffer for late <script>, <!ENTITY> XXE, and <foreignObject>, and blocks off-allowlist redirects', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'reldock-icon-sec-'));
    tempDirs.push(dir);

    const padding = '<!-- ' + 'x'.repeat(6000) + ' -->';
    const lateScriptSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg">${padding}<script>alert(1)</script></svg>`,
      'utf8',
    );
    const xxeSvg = Buffer.from(
      '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg"><text>&xxe;</text></svg>',
      'utf8',
    );
    const foreignObjSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject width="96" height="96"><div>hi</div></foreignObject></svg>',
      'utf8',
    );

    expect(looksLikeUnsafeSvg(lateScriptSvg)).toBe(true);
    expect(looksLikeUnsafeSvg(xxeSvg)).toBe(true);
    expect(looksLikeUnsafeSvg(foreignObjSvg)).toBe(true);
    await expect(normalizeBufferToWebp(lateScriptSvg)).rejects.toThrow(/unsafe/i);
    await expect(normalizeBufferToWebp(xxeSvg)).rejects.toThrow(/unsafe/i);
    await expect(normalizeBufferToWebp(foreignObjSvg)).rejects.toThrow(/unsafe/i);

    const pngBuf = await sharp({
      create: { width: 96, height: 96, channels: 4, background: { r: 20, g: 40, b: 80, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const redirectedResponse = new Response(new Uint8Array(pngBuf), { status: 200 });
    Object.defineProperty(redirectedResponse, 'url', {
      value: 'https://evil.example/hijacked.png',
    });

    const result = await syncAppIcon(
      'redirect-app',
      'Redirect App',
      'https://avatars.githubusercontent.com/u/12345?v=4',
      dir,
      { fetchImpl: async () => redirectedResponse },
    );
    expect(result.source).toBe('fallback');
    const meta = await sharp(readFileSync(result.filePath)).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(96);
    expect(meta.height).toBe(96);
  });
});
