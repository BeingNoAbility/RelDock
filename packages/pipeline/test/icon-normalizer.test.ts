import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALLOWED_ICON_HOSTS,
  ICON_FETCH_TIMEOUT_MS,
  ICON_SIZE_PX,
  MAX_ICON_BYTES,
  SQUIRCLE_PALETTE,
  extractInitials,
  isAllowedIconUrl,
  looksLikeUnsafeSvg,
  normalizeBufferToWebp,
  renderFallbackIconWebp,
  syncAppIcon,
} from '../src/index.js';

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const channels = [0, 2, 4].map((i) => {
    const srgb = Number.parseInt(clean.slice(i, i + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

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

  it('enforces 2 MB limit, 5s timeout constant, and Flathub/F-Droid allowlisted hosts', async () => {
    expect(MAX_ICON_BYTES).toBe(2 * 1024 * 1024);
    expect(ICON_FETCH_TIMEOUT_MS).toBe(5_000);
    expect(ALLOWED_ICON_HOSTS.has('dl.flathub.org')).toBe(true);
    expect(ALLOWED_ICON_HOSTS.has('flathub.org')).toBe(true);
    expect(ALLOWED_ICON_HOSTS.has('f-droid.org')).toBe(true);

    expect(isAllowedIconUrl('https://dl.flathub.org/media/a/icon.png')).toBe(true);
    expect(isAllowedIconUrl('https://flathub.org/api/v2/appstream/a')).toBe(true);
    expect(isAllowedIconUrl('https://f-droid.org/repo/org.app/en-US/icon.png')).toBe(true);
    expect(isAllowedIconUrl('http://f-droid.org/repo/org.app/en-US/icon.png')).toBe(false);
    expect(isAllowedIconUrl('https://mirror.f-droid.org/repo/org.app/en-US/icon.png')).toBe(false);

    const oversized = Buffer.alloc(MAX_ICON_BYTES + 1, 0x41);
    await expect(normalizeBufferToWebp(oversized)).rejects.toThrow(/unsafe|invalid/i);
  });

  it('uses fit:contain with transparent alpha background so non-square & transparent logos are never cropped or black-boxed', async () => {
    // 1) Wide opaque 3-channel RGB PNG (160x80) -> must letterbox with transparent alpha=0 top/bottom!
    const wideOpaquePng = await sharp({
      create: { width: 160, height: 80, channels: 3, background: { r: 30, g: 120, b: 210 } },
    })
      .png()
      .toBuffer();

    const wideWebp = await normalizeBufferToWebp(wideOpaquePng);
    const wideMeta = await sharp(wideWebp).metadata();
    expect(wideMeta.format).toBe('webp');
    expect(wideMeta.width).toBe(ICON_SIZE_PX);
    expect(wideMeta.height).toBe(ICON_SIZE_PX);
    expect(wideMeta.hasAlpha).toBe(true);

    const { data: wideRaw, info: wideInfo } = await sharp(wideWebp)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Top-left corner (0, 0) lies inside letterbox band -> transparent (alpha=0), NOT black!
    expect(wideRaw[3]).toBe(0);
    // Center pixel (48, 48) lies inside the blue logo -> opaque (alpha=255)
    const centerIdx = (48 * wideInfo.width + 48) * 4;
    expect(wideRaw[centerIdx + 3]).toBe(255);
    expect(wideRaw[centerIdx + 2]).toBeGreaterThan(180);

    // 2) Transparent RGBA irregular SVG shape -> preserves transparent corners!
    const diamondSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><polygon points="64,8 120,64 64,120 8,64" fill="#2563EB"/></svg>',
      'utf8',
    );
    const diamondWebp = await normalizeBufferToWebp(diamondSvg);
    const { data: diamondRaw, info: diamondInfo } = await sharp(diamondWebp)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(diamondRaw[3]).toBe(0);
    const dCenter = (48 * diamondInfo.width + 48) * 4;
    expect(diamondRaw[dCenter + 3]).toBe(255);
  });

  it('uses 6 low-saturation WCAG AA fog swatches and 2-letter monograms for fallback icons', () => {
    expect(SQUIRCLE_PALETTE).toHaveLength(6);
    for (const swatch of SQUIRCLE_PALETTE) {
      expect(contrastRatio(swatch.bg, swatch.fg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(extractInitials('PDFsam Basic')).toBe('PB');
    expect(extractInitials('Tabby')).toBe('TA');
    expect(extractInitials('PocketPal AI')).toBe('PA');
    expect(extractInitials('Stats')).toBe('ST');
    expect(extractInitials('Vibe')).toBe('VI');
  });
});
