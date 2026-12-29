import { ShareStackPayloadSchema, type ShareStackPayload } from '@reldock/schema';

export const SHARE_HASH_PREFIX = '#stack=';
export const MAX_SHARE_HASH_LENGTH = 2048;

const FORBIDDEN_TITLE_PATTERN =
  /(?:https?:\/\/|javascript:|data:|powershell|pwsh|cmd\.exe|\b(?:curl|wget|irm|iex|invoke-expression|bash|sh)\b)/i;

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export interface EncodeShareStackInput {
  ids: readonly string[];
  title?: string;
}

export interface EncodeShareStackResult {
  hash: string;
  encoded: string;
  payload: ShareStackPayload;
}

export type DecodeShareStackResult =
  | { ok: true; payload: ShareStackPayload; droppedUnknownIds: string[] }
  | { ok: false; error: string };

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): string {
  if (!encoded || !BASE64URL_PATTERN.test(encoded)) {
    throw new Error('Invalid base64url payload');
  }
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(`${padded}${'='.repeat(padLen)}`);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function assertSafeTitle(title: string | undefined): void {
  if (title && FORBIDDEN_TITLE_PATTERN.test(title)) {
    throw new Error('Share stack title must not contain URLs or shell commands');
  }
}

export function encodeShareStack(
  input: EncodeShareStackInput,
  allowedCatalogIds?: ReadonlySet<string>,
): EncodeShareStackResult {
  const dedupedIds = [...new Set(input.ids.map((id) => id.trim()).filter(Boolean))];
  if (allowedCatalogIds) {
    const unknown = dedupedIds.filter((id) => !allowedCatalogIds.has(id));
    if (unknown.length > 0) {
      throw new Error(`Unknown catalog app IDs in share stack: ${unknown.join(', ')}`);
    }
  }

  const trimmedTitle = input.title?.trim();
  assertSafeTitle(trimmedTitle);

  const payload = ShareStackPayloadSchema.parse({
    v: 1,
    ids: dedupedIds,
    ...(trimmedTitle ? { title: trimmedTitle } : {}),
  });

  const encoded = toBase64Url(JSON.stringify(payload));
  const hash = `${SHARE_HASH_PREFIX}${encoded}`;
  if (hash.length > MAX_SHARE_HASH_LENGTH) {
    throw new Error(`Encoded share hash exceeds max length (${MAX_SHARE_HASH_LENGTH})`);
  }
  return { hash, encoded, payload };
}

function extractRawEncoded(hashOrEncoded: string): string {
  const trimmed = hashOrEncoded.trim();
  if (trimmed.startsWith(SHARE_HASH_PREFIX)) {
    return trimmed.slice(SHARE_HASH_PREFIX.length);
  }
  if (trimmed.startsWith('stack=')) {
    return trimmed.slice('stack='.length);
  }
  return trimmed;
}

export function decodeShareStack(
  hashOrEncoded: string,
  options: { allowedCatalogIds?: ReadonlySet<string>; strictCatalog?: boolean } = {},
): DecodeShareStackResult {
  if (hashOrEncoded.length > MAX_SHARE_HASH_LENGTH) {
    return { ok: false, error: 'Share hash exceeds maximum permitted length' };
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(fromBase64Url(extractRawEncoded(hashOrEncoded)));
  } catch (err) {
    return { ok: false, error: `Malformed share payload: ${(err as Error).message}` };
  }

  const result = ShareStackPayloadSchema.safeParse(parsedJson);
  if (!result.success) {
    return {
      ok: false,
      error: `Invalid share stack schema: ${result.error.issues.map((i) => i.message).join('; ')}`,
    };
  }
  if (result.data.title && FORBIDDEN_TITLE_PATTERN.test(result.data.title)) {
    return { ok: false, error: 'Rejected unsafe URL or command pattern in stack title' };
  }

  const dedupedIds = [...new Set(result.data.ids)];
  const allowed = options.allowedCatalogIds;
  if (!allowed) {
    return { ok: true, payload: { ...result.data, ids: dedupedIds }, droppedUnknownIds: [] };
  }

  const knownIds = dedupedIds.filter((id) => allowed.has(id));
  const unknownIds = dedupedIds.filter((id) => !allowed.has(id));
  if (unknownIds.length > 0 && (options.strictCatalog ?? true)) {
    return { ok: false, error: `Unknown catalog app IDs: ${unknownIds.join(', ')}` };
  }
  if (knownIds.length === 0) {
    return { ok: false, error: 'No valid catalog app IDs remaining in share stack' };
  }
  return {
    ok: true,
    payload: { ...result.data, ids: knownIds },
    droppedUnknownIds: unknownIds,
  };
}
