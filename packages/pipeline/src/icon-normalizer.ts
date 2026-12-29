import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import type { FetchLike, IconResult } from './types.js';

export const ICON_SIZE_PX = 96;
const MAX_ICON_BYTES = 5 * 1024 * 1024;
const ICON_FETCH_TIMEOUT_MS = 10_000;

const ALLOWED_ICON_HOSTS = new Set([
  'avatars.githubusercontent.com',
  'raw.githubusercontent.com',
  'github.com',
  'objects.githubusercontent.com',
]);

const SQUIRCLE_PALETTE: ReadonlyArray<{ bg: string; fg: string; border: string }> = [
  { bg: '#E8EEF5', fg: '#2F5D8A', border: '#D1DFEC' },
  { bg: '#EAF2EE', fg: '#2D6A4F', border: '#D2E5DB' },
  { bg: '#F2EFEA', fg: '#6B5B3E', border: '#E4DDD2' },
  { bg: '#EEF0F4', fg: '#3F4C5E', border: '#DCE0E8' },
  { bg: '#F3ECEE', fg: '#7A4452', border: '#E6D6DB' },
  { bg: '#ECEFF6', fg: '#41527A', border: '#D8DFEE' },
  { bg: '#EDF3F3', fg: '#2F6568', border: '#D4E4E4' },
  { bg: '#F1EFF5', fg: '#584B76', border: '#DFDAEA' },
];

export interface IconSyncOptions {
  fetchImpl?: FetchLike;
  skipFetch?: boolean;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function extractInitials(name: string): string {
  const words = name.trim().split(/[\s_-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`.toUpperCase();
  }
  const clean = name.replace(/[^A-Za-z0-9]/g, '');
  return (clean.slice(0, 2) || 'RD').toUpperCase();
}

function escapeSvgText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildFallbackSquircleSvg(id: string, name: string): string {
  const palette = SQUIRCLE_PALETTE[hashString(id) % SQUIRCLE_PALETTE.length]!;
  const initials = escapeSvgText(extractInitials(name));
  const fontSize = initials.length === 1 ? 42 : 34;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_SIZE_PX}" height="${ICON_SIZE_PX}" viewBox="0 0 96 96">`,
    `<rect x="1" y="1" width="94" height="94" rx="22" fill="${palette.bg}" stroke="${palette.border}" stroke-width="2"/>`,
    `<text x="48" y="49" text-anchor="middle" dominant-baseline="central" font-family="DejaVu Sans,Arial,sans-serif" font-size="${fontSize}" font-weight="700" fill="${palette.fg}">${initials}</text>`,
    '</svg>',
  ].join('');
}

export function isAllowedIconUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_ICON_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Scans the entire buffer for unsafe SVG/XML constructs (XXE <!ENTITY>,
 * <foreignObject>, <script>, javascript:, inline event handlers).
 */
export function looksLikeUnsafeSvg(buf: Buffer): boolean {
  const text = buf.toString('utf8').toLowerCase();
  const isXmlOrSvg =
    text.includes('<svg') || text.includes('<!entity') || text.includes('<!doctype');
  if (!isXmlOrSvg) return false;
  return (
    text.includes('<!entity') ||
    text.includes('<foreignobject') ||
    text.includes('<script') ||
    text.includes('javascript:') ||
    /\son[a-z]+\s*=/.test(text)
  );
}

export async function normalizeBufferToWebp(input: Buffer): Promise<Buffer> {
  if (input.length === 0 || input.length > MAX_ICON_BYTES || looksLikeUnsafeSvg(input)) {
    throw new Error('Rejected invalid or unsafe icon buffer');
  }
  return sharp(input, { failOn: 'error', limitInputPixels: 16_777_216 })
    .resize(ICON_SIZE_PX, ICON_SIZE_PX, { fit: 'cover', position: 'centre' })
    .webp({ quality: 82 })
    .toBuffer();
}

export async function renderFallbackIconWebp(id: string, name: string): Promise<Buffer> {
  const svg = buildFallbackSquircleSvg(id, name);
  return sharp(Buffer.from(svg, 'utf8'))
    .resize(ICON_SIZE_PX, ICON_SIZE_PX)
    .webp({ quality: 86 })
    .toBuffer();
}

function withAvatarSizeHint(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    if (url.hostname.toLowerCase() === 'avatars.githubusercontent.com') {
      url.searchParams.set('s', '192');
      return url.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

async function tryFetchIconBuffer(
  avatarUrl: string,
  fetchImpl: FetchLike,
): Promise<Buffer | null> {
  if (!isAllowedIconUrl(avatarUrl)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ICON_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(withAvatarSizeHint(avatarUrl), {
      headers: { 'User-Agent': 'RelDock-Pipeline/0.1' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    if (res.url && !isAllowedIconUrl(res.url)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 0 && buf.length <= MAX_ICON_BYTES ? buf : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function syncAppIcon(
  id: string,
  name: string,
  avatarUrl: string | null | undefined,
  iconsDir: string,
  opts: IconSyncOptions = {},
): Promise<IconResult> {
  mkdirSync(iconsDir, { recursive: true });
  const filePath = join(iconsDir, `${id}.webp`);
  let output: Buffer | null = null;
  let source: 'fetched' | 'fallback' = 'fallback';

  if (!opts.skipFetch && avatarUrl) {
    const rawBuf = await tryFetchIconBuffer(avatarUrl, opts.fetchImpl ?? fetch);
    if (rawBuf) {
      try {
        output = await normalizeBufferToWebp(rawBuf);
        source = 'fetched';
      } catch {
        output = null;
      }
    }
  }

  if (!output) {
    output = await renderFallbackIconWebp(id, name);
    source = 'fallback';
  }

  writeFileSync(filePath, output);
  return { iconPath: `icons/${id}.webp`, filePath, source, bytes: output.length };
}

export async function inspectWebpIcon(filePath: string): Promise<{
  format: string;
  width: number;
  height: number;
  bytes: number;
  base64: string;
}> {
  const buf = readFileSync(filePath);
  const meta = await sharp(buf).metadata();
  return {
    format: meta.format ?? 'unknown',
    width: meta.width ?? 0,
    height: meta.height ?? 0,
    bytes: buf.length,
    base64: buf.toString('base64'),
  };
}
