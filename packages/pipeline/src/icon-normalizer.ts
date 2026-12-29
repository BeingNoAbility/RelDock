import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ALLOWED_ICON_HOSTS, isAllowedIconUrl } from '@reldock/schema';
import type { FetchLike, IconOrigin, IconResult } from './types.js';

export { ALLOWED_ICON_HOSTS, isAllowedIconUrl };

export const ICON_SIZE_PX = 96;
export const MAX_ICON_BYTES = 2 * 1024 * 1024;
export const ICON_FETCH_TIMEOUT_MS = 5_000;

export const SQUIRCLE_PALETTE: ReadonlyArray<{ bg: string; fg: string; border: string }> = [
  { bg: '#EDF1F6', fg: '#2B4663', border: '#DCE4EE' },
  { bg: '#EDF3F0', fg: '#294E3F', border: '#DAE6DF' },
  { bg: '#F3F0EB', fg: '#524634', border: '#E5DFD5' },
  { bg: '#EFF1F4', fg: '#384352', border: '#DFE3E9' },
  { bg: '#ECF2F2', fg: '#284D50', border: '#D9E5E5' },
  { bg: '#F1F0F3', fg: '#464156', border: '#E2E0E8' },
];

export interface IconSyncOptions {
  fetchImpl?: FetchLike;
  skipFetch?: boolean;
  timeoutMs?: number;
  origin?: Exclude<IconOrigin, 'fallback-monogram'>;
}

export type IconFetchResult = { ok: true; buffer: Buffer } | { ok: false; reason: string };

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function extractInitials(name: string): string {
  const words = name
    .trim()
    .split(/[\s_-]+/)
    .map((part) => part.replace(/[^A-Za-z0-9]/g, ''))
    .filter(Boolean);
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
  const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
  return sharp(input, { failOn: 'error', limitInputPixels: 16_777_216 })
    .ensureAlpha()
    .resize(ICON_SIZE_PX, ICON_SIZE_PX, { fit: 'contain', position: 'centre', background: transparent })
    .webp({ quality: 82 })
    .toBuffer();
}

export async function renderFallbackIconWebp(id: string, name: string): Promise<Buffer> {
  const svg = buildFallbackSquircleSvg(id, name);
  return sharp(Buffer.from(svg, 'utf8')).resize(ICON_SIZE_PX, ICON_SIZE_PX).webp({ quality: 86 }).toBuffer();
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

export function describeIconFetchError(err: unknown, timeoutMs: number): string {
  if (err instanceof Error && err.name === 'AbortError') return `timeout after ${timeoutMs}ms`;
  return err instanceof Error ? err.message : String(err);
}

async function readCheckedIconResponse(res: Response): Promise<IconFetchResult> {
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  if (res.url && !isAllowedIconUrl(res.url)) return { ok: false, reason: 'redirected to disallowed host' };
  const declaredLen = Number.parseInt(res.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(declaredLen) && declaredLen > MAX_ICON_BYTES) {
    return { ok: false, reason: `exceeds ${MAX_ICON_BYTES} byte limit` };
  }
  const rawBuf = Buffer.from(await res.arrayBuffer());
  if (rawBuf.length === 0 || rawBuf.length > MAX_ICON_BYTES) {
    return { ok: false, reason: `invalid payload size (${rawBuf.length} bytes)` };
  }
  return { ok: true, buffer: await normalizeBufferToWebp(rawBuf) };
}

export async function fetchAndNormalizeIcon(
  rawUrl: string,
  opts: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<IconFetchResult> {
  if (!isAllowedIconUrl(rawUrl)) return { ok: false, reason: 'disallowed icon URL host or protocol' };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? ICON_FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(withAvatarSizeHint(rawUrl), {
      headers: { 'User-Agent': 'RelDock-Pipeline/0.1' },
      signal: controller.signal,
    });
    return await readCheckedIconResponse(res);
  } catch (err) {
    return { ok: false, reason: describeIconFetchError(err, timeoutMs) };
  } finally {
    clearTimeout(timer);
  }
}

export async function syncAppIcon(
  id: string,
  name: string,
  iconUrl: string | null | undefined,
  iconsDir: string,
  opts: IconSyncOptions = {},
): Promise<IconResult> {
  mkdirSync(iconsDir, { recursive: true });
  const filePath = join(iconsDir, `${id}.webp`);
  if (!opts.skipFetch && iconUrl) {
    const fetched = await fetchAndNormalizeIcon(iconUrl, opts);
    if (fetched.ok) {
      writeFileSync(filePath, fetched.buffer);
      return { iconPath: `icons/${id}.webp`, filePath, source: 'fetched', origin: opts.origin ?? 'org-avatar', bytes: fetched.buffer.length };
    }
  }
  const fallback = await renderFallbackIconWebp(id, name);
  writeFileSync(filePath, fallback);
  return { iconPath: `icons/${id}.webp`, filePath, source: 'fallback', origin: 'fallback-monogram', bytes: fallback.length };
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
  return { format: meta.format ?? 'unknown', width: meta.width ?? 0, height: meta.height ?? 0, bytes: buf.length, base64: buf.toString('base64') };
}
