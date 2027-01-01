const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50] as const;
const GIF87A_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] as const;
const GIF89A_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] as const;

const GZIP_MAGIC = [0x1f, 0x8b] as const;
const UTF16_LE_BOM = [0xff, 0xfe] as const;
const UTF16_BE_BOM = [0xfe, 0xff] as const;
const UTF32_BE_BOM = [0x00, 0x00, 0xfe, 0xff] as const;
const UTF32_LE_BOM = [0xff, 0xfe, 0x00, 0x00] as const;
const UTF8_BOM = [0xef, 0xbb, 0xbf] as const;

const DISALLOWED_SVG_PREFIXES: ReadonlyArray<readonly number[]> = [
  GZIP_MAGIC,
  UTF16_LE_BOM,
  UTF16_BE_BOM,
  UTF32_BE_BOM,
  UTF32_LE_BOM,
];

const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });

const FORBIDDEN_SVG_LITERALS = [
  '<!doctype',
  '<!entity',
  '<foreignobject',
  '<script',
  'javascript:',
  '<?xml-stylesheet',
] as const;

const FORBIDDEN_SVG_PATTERNS = [
  /<[a-z0-9_-]+:foreignobject(?=[\s/>])/i,
  /<[a-z0-9_-]+:script(?=[\s/>])/i,
  /\son[a-z]+\s*=/i,
] as const;

const SVG_START_RE = /^<(?:svg(?=[\s/>:])|\?xml(?=[\s?]))/i;
const SVG_ELEMENT_RE = /<(?:[a-z0-9_-]+:)?svg(?=[\s/>])/i;
const RESOURCE_TAG_RE = /<(?:[a-z0-9_-]+:)?(?:image|use|feimage)(?=[\s/>])/gi;
const ATTR_RE = /(?<=^|[\s/"'])([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>"']*))/g;

function matchesBytesAt(buf: Buffer, offset: number, expected: readonly number[]): boolean {
  if (buf.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    if (buf[offset + i] !== expected[i]) return false;
  }
  return true;
}

/**
 * Channel 1 — Exact Raster Magic Allowlist (PNG, JPEG, WebP, GIF).
 * Passes straight to libvips raster decoders without invoking librsvg/libxml2.
 * ICO is excluded because sharp/libvips does not decode ICO.
 */
export function isAllowedRasterBuffer(buf: Buffer): boolean {
  if (matchesBytesAt(buf, 0, PNG_MAGIC)) return true;
  if (matchesBytesAt(buf, 0, JPEG_MAGIC)) return true;
  if (matchesBytesAt(buf, 0, RIFF_MAGIC) && matchesBytesAt(buf, 8, WEBP_MAGIC)) return true;
  return matchesBytesAt(buf, 0, GIF87A_MAGIC) || matchesBytesAt(buf, 0, GIF89A_MAGIC);
}

function hasDisallowedSvgBytes(buf: Buffer): boolean {
  if (buf.length === 0 || buf.includes(0x00)) return true;
  return DISALLOWED_SVG_PREFIXES.some((prefix) => matchesBytesAt(buf, 0, prefix));
}

function decodeStrictUtf8(buf: Buffer): string | null {
  const payload = matchesBytesAt(buf, 0, UTF8_BOM) ? buf.subarray(UTF8_BOM.length) : buf;
  try {
    return UTF8_FATAL_DECODER.decode(payload);
  } catch {
    return null;
  }
}

function findTagEnd(text: string, start: number): number {
  let quote: string | null = null;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function hasDisallowedHrefAttr(attrs: string): boolean {
  ATTR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR_RE.exec(attrs)) !== null) {
    const name = (match[1] ?? '').toLowerCase();
    if (name !== 'href' && !name.endsWith(':href')) continue;
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    if (!value.startsWith('#')) return true;
  }
  return false;
}

function hasUnsafeSvgResourceTag(text: string): boolean {
  RESOURCE_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = RESOURCE_TAG_RE.exec(text)) !== null) {
    const attrStart = match.index + match[0].length;
    const tagEnd = findTagEnd(text, attrStart);
    if (tagEnd === -1) return true;
    if (hasDisallowedHrefAttr(text.slice(attrStart, tagEnd))) return true;
  }
  return false;
}

/**
 * Channel 2 — Strict Pure UTF-8 SVG validator.
 * Rejects SVGZ (gzip), UTF-16/UTF-32 BOMs, any NUL byte, non-SVG payloads,
 * XML/script/handler vectors, and external <image>/<use>/<feImage> references.
 */
export function isSafeUtf8SvgBuffer(buf: Buffer): boolean {
  if (hasDisallowedSvgBytes(buf)) return false;
  const decoded = decodeStrictUtf8(buf);
  if (decoded === null) return false;
  const trimmed = decoded.trimStart();
  if (!SVG_START_RE.test(trimmed) || !SVG_ELEMENT_RE.test(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  if (FORBIDDEN_SVG_LITERALS.some((token) => lower.includes(token))) return false;
  if (FORBIDDEN_SVG_PATTERNS.some((pattern) => pattern.test(trimmed))) return false;
  return !hasUnsafeSvgResourceTag(trimmed);
}

/**
 * Strict two-channel gate: allows ONLY allowlisted raster magic or safe pure UTF-8 SVG.
 */
export function isAllowedIconBuffer(buf: Buffer): boolean {
  if (buf.length === 0) return false;
  return isAllowedRasterBuffer(buf) || isSafeUtf8SvgBuffer(buf);
}

/**
 * Backward-compatible predicate: true when a non-raster buffer fails strict UTF-8 SVG safety.
 */
export function looksLikeUnsafeSvg(buf: Buffer): boolean {
  if (buf.length === 0 || isAllowedRasterBuffer(buf)) return false;
  return !isSafeUtf8SvgBuffer(buf);
}
