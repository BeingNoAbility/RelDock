import type { CrossRegistryCandidate, CrossRegistryRecord, FetchLike } from './types.js';

const HOMEBREW_CASK_API_URL = 'https://formulae.brew.sh/api/cask.json';
const SCOOP_RAW_BASE = 'https://raw.githubusercontent.com/ScoopInstaller';
const FLATHUB_VERIFY_BASE = 'https://flathub.org/api/v2/verification';
const FETCH_TIMEOUT_MS = 20_000;

interface RawBrewCask {
  token?: string;
  version?: string;
  url?: string;
  sha256?: string;
  variations?: Record<string, { url?: string; sha256?: string }>;
}

interface RawScoopBlock {
  url?: string | string[];
  hash?: string | string[];
}

interface RawScoopManifest extends RawScoopBlock {
  version?: string;
  architecture?: Record<string, RawScoopBlock>;
}

function normalizeSha256Candidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'no_check' || trimmed === ':no_check') return null;
  const stripped = trimmed.toLowerCase().startsWith('sha256:')
    ? trimmed.slice(7).trim()
    : trimmed;
  return /^[a-fA-F0-9]{64}$/.test(stripped) ? stripped.toLowerCase() : null;
}

function addCandidate(
  seen: Map<string, CrossRegistryCandidate>,
  url: string | undefined,
  sha256: string | null,
  variant?: string,
): void {
  if (!url?.trim()) return;
  const cleanUrl = url.trim();
  const existing = seen.get(cleanUrl);
  if (!existing || (!existing.sha256 && sha256)) {
    seen.set(cleanUrl, { url: cleanUrl, sha256, ...(variant ? { variant } : {}) });
  }
}

export function parseHomebrewCasks(rawList: unknown): Map<string, CrossRegistryRecord> {
  const index = new Map<string, CrossRegistryRecord>();
  if (!Array.isArray(rawList)) return index;
  for (const item of rawList as RawBrewCask[]) {
    if (!item.token || !item.version) continue;
    const candidates = new Map<string, CrossRegistryCandidate>();
    const baseSha = normalizeSha256Candidate(item.sha256);
    addCandidate(candidates, item.url, baseSha, 'default');
    if (item.variations && typeof item.variations === 'object') {
      for (const [varName, variation] of Object.entries(item.variations)) {
        const sha =
          variation.sha256 !== undefined
            ? normalizeSha256Candidate(variation.sha256)
            : baseSha;
        addCandidate(candidates, variation.url ?? item.url, sha, varName);
      }
    }
    index.set(item.token.toLowerCase(), {
      id: item.token,
      version: item.version,
      candidates: [...candidates.values()],
    });
  }
  return index;
}

function collectScoopBlock(
  block: RawScoopBlock | undefined,
  variant: string,
  seen: Map<string, CrossRegistryCandidate>,
): void {
  if (!block?.url) return;
  const urls = Array.isArray(block.url) ? block.url : [block.url];
  const hashes = Array.isArray(block.hash) ? block.hash : block.hash ? [block.hash] : [];
  urls.forEach((url, idx) => addCandidate(seen, url, normalizeSha256Candidate(hashes[idx]), variant));
}

export function parseScoopManifest(id: string, raw: unknown): CrossRegistryRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const manifest = raw as RawScoopManifest;
  if (!manifest.version) return null;
  const seen = new Map<string, CrossRegistryCandidate>();
  collectScoopBlock(manifest, 'default', seen);
  if (manifest.architecture && typeof manifest.architecture === 'object') {
    for (const [archKey, block] of Object.entries(manifest.architecture)) {
      collectScoopBlock(block, archKey, seen);
    }
  }
  return { id, version: manifest.version, candidates: [...seen.values()] };
}

async function fetchJsonSafe(
  url: string,
  fetchImpl: FetchLike,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'RelDock-Pipeline/0.1' },
      signal: controller.signal,
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHomebrewCaskIndex(
  fetchImpl: FetchLike = fetch,
): Promise<Map<string, CrossRegistryRecord>> {
  return parseHomebrewCasks(await fetchJsonSafe(HOMEBREW_CASK_API_URL, fetchImpl, 30_000));
}

function resolveScoopUrls(spec: string): string[] {
  const normalized = spec.trim().toLowerCase();
  const slashIdx = normalized.indexOf('/');
  if (slashIdx > 0) {
    const bucket = normalized.slice(0, slashIdx);
    const pkg = normalized.slice(slashIdx + 1);
    const repo = bucket === 'main' ? 'Main' : bucket === 'extras' ? 'Extras' : null;
    return repo ? [`${SCOOP_RAW_BASE}/${repo}/master/bucket/${encodeURIComponent(pkg)}.json`] : [];
  }
  const encoded = encodeURIComponent(normalized);
  return [
    `${SCOOP_RAW_BASE}/Extras/master/bucket/${encoded}.json`,
    `${SCOOP_RAW_BASE}/Main/master/bucket/${encoded}.json`,
  ];
}

export async function fetchScoopIndex(
  scoopSpecs: readonly string[],
  fetchImpl: FetchLike = fetch,
): Promise<Map<string, CrossRegistryRecord>> {
  const uniqueSpecs = [...new Set(scoopSpecs.map((s) => s.trim().toLowerCase()).filter(Boolean))];
  const index = new Map<string, CrossRegistryRecord>();
  await Promise.all(
    uniqueSpecs.map(async (spec) => {
      for (const url of resolveScoopUrls(spec)) {
        const parsed = parseScoopManifest(spec, await fetchJsonSafe(url, fetchImpl, 12_000));
        if (parsed) {
          index.set(spec, parsed);
          break;
        }
      }
    }),
  );
  return index;
}

export async function fetchFlathubVerification(
  flathubId: string,
  fetchImpl: FetchLike = fetch,
): Promise<boolean> {
  const url = `${FLATHUB_VERIFY_BASE}/${encodeURIComponent(flathubId)}/status`;
  const data = (await fetchJsonSafe(url, fetchImpl, 8_000)) as { verified?: boolean } | null;
  return Boolean(data?.verified);
}
