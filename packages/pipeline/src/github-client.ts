import type { RawReleaseAsset } from '@reldock/schema';
import {
  mapRawAsset,
  mapReleaseData,
  mapRepoMetadata,
  sanitizeReleaseSummary,
  type RawGitHubAsset,
  type RawGitHubRelease,
  type RawGitHubRepo,
} from './github-parse.js';
import type { FetchLike, GitHubReleaseData, GitHubRepoMetadata } from './types.js';

export { sanitizeReleaseSummary };

const GITHUB_API_ORIGIN = 'https://api.github.com';
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 500;
const MAX_ASSET_PAGES = 10;

export class GitHubRateLimitError extends Error {
  readonly status: number;
  readonly resetAt: string | null;

  constructor(path: string, status: number, resetEpochHeader: string | null) {
    const epoch = resetEpochHeader ? Number.parseInt(resetEpochHeader, 10) : Number.NaN;
    const resetAt = Number.isFinite(epoch) ? new Date(epoch * 1000).toISOString() : null;
    const suffix = resetAt ? ` (resets at ${resetAt})` : '';
    super(`GitHub API rate limit exceeded on ${path} (HTTP ${status})${suffix}`);
    this.name = 'GitHubRateLimitError';
    this.status = status;
    this.resetAt = resetAt;
  }
}

export interface GitHubClientOptions {
  token?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}

function buildHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'RelDock-Pipeline/0.1',
  };
  const resolved = token ?? process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  if (resolved?.trim()) headers.Authorization = `Bearer ${resolved.trim()}`;
  return headers;
}

function isRateLimitedResponse(res: Response): boolean {
  if (res.status === 429) return true;
  if (res.status !== 403) return false;
  return res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after');
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type FetchAttempt<T> =
  | { done: true; status: number; data: T | null }
  | { done: false; retryable: boolean; error: unknown };

async function attemptGitHubJson<T>(
  url: string,
  path: string,
  opts: GitHubClientOptions,
): Promise<FetchAttempt<T>> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetchFn(url, { headers: buildHeaders(opts.token), signal: controller.signal });
    } catch (err) {
      return { done: false, retryable: !(err instanceof GitHubRateLimitError), error: err };
    }
    if (isRateLimitedResponse(res)) {
      const err = new GitHubRateLimitError(path, res.status, res.headers.get('x-ratelimit-reset'));
      return { done: false, retryable: false, error: err };
    }
    if (res.status === 404 || res.status === 403) return { done: true, status: res.status, data: null };
    if (res.status >= 500) {
      return { done: false, retryable: true, error: new Error(`GitHub API ${path} returned HTTP ${res.status}`) };
    }
    if (!res.ok) {
      return { done: false, retryable: false, error: new Error(`GitHub API ${path} returned HTTP ${res.status}`) };
    }
    try {
      return { done: true, status: res.status, data: (await res.json()) as T };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return { done: false, retryable: isAbort, error: err };
    }
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGitHubJson<T>(
  path: string,
  opts: GitHubClientOptions,
): Promise<{ status: number; data: T | null }> {
  const url = `${GITHUB_API_ORIGIN}${path}`;
  if (new URL(url).origin !== GITHUB_API_ORIGIN) {
    throw new Error(`Refused non-GitHub API request: ${path}`);
  }
  const maxRetries = Math.max(0, opts.maxRetries ?? DEFAULT_MAX_RETRIES);
  const retryDelayMs = Math.max(0, opts.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const result = await attemptGitHubJson<T>(url, path, opts);
    if (result.done) return { status: result.status, data: result.data };
    if (!result.retryable || attempt >= maxRetries) throw result.error;
    const backoffMs = retryDelayMs * 2 ** attempt;
    if (backoffMs > 0) await sleepMs(backoffMs);
  }
  throw new Error(`GitHub API ${path} exhausted retries`);
}

function encodeRepoPath(repoSlug: string): string {
  const [owner, repo] = repoSlug.split('/');
  if (!owner || !repo) throw new Error(`Invalid GitHub repo slug: "${repoSlug}"`);
  return `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

async function fetchAllReleaseAssets(
  repoPath: string,
  releaseId: number,
  inlineAssets: readonly RawGitHubAsset[],
  opts: GitHubClientOptions,
): Promise<RawReleaseAsset[]> {
  if (inlineAssets.length < 100) {
    return inlineAssets.map(mapRawAsset).filter((a): a is RawReleaseAsset => a !== null);
  }
  const collected: RawReleaseAsset[] = [];
  for (let page = 1; page <= MAX_ASSET_PAGES; page += 1) {
    const path = `/repos/${repoPath}/releases/${releaseId}/assets?per_page=100&page=${page}`;
    const res = await fetchGitHubJson<RawGitHubAsset[]>(path, opts);
    if (!res.data || res.data.length === 0) break;
    for (const item of res.data) {
      const mapped = mapRawAsset(item);
      if (mapped) collected.push(mapped);
    }
    if (res.data.length < 100) break;
  }
  return collected;
}

export async function fetchGitHubRepo(
  repoSlug: string,
  opts: GitHubClientOptions = {},
): Promise<GitHubRepoMetadata> {
  const res = await fetchGitHubJson<RawGitHubRepo>(`/repos/${encodeRepoPath(repoSlug)}`, opts);
  if (!res.data) {
    const reason = res.status === 403 ? 'forbidden (HTTP 403)' : `not found (HTTP ${res.status})`;
    throw new Error(`GitHub repo ${repoSlug} ${reason}`);
  }
  return mapRepoMetadata(res.data);
}

async function fetchRawLatestOrFirstRelease(
  repoPath: string,
  repoSlug: string,
  opts: GitHubClientOptions,
): Promise<RawGitHubRelease> {
  const latestRes = await fetchGitHubJson<RawGitHubRelease>(
    `/repos/${repoPath}/releases/latest`,
    opts,
  );
  if (latestRes.status === 403) {
    throw new Error(`GitHub releases for ${repoSlug} forbidden (HTTP 403)`);
  }
  if (latestRes.data) return latestRes.data;
  const listRes = await fetchGitHubJson<RawGitHubRelease[]>(
    `/repos/${repoPath}/releases?per_page=1`,
    opts,
  );
  const first = listRes.data?.[0];
  if (!first) throw new Error(`No GitHub releases found for ${repoSlug}`);
  return first;
}

export async function fetchLatestRelease(
  repoSlug: string,
  opts: GitHubClientOptions = {},
): Promise<GitHubReleaseData> {
  const repoPath = encodeRepoPath(repoSlug);
  const release = await fetchRawLatestOrFirstRelease(repoPath, repoSlug, opts);
  const assets = await fetchAllReleaseAssets(repoPath, release.id, release.assets ?? [], opts);
  return mapReleaseData(release, assets);
}

export async function checkArtifactAttestation(
  repoSlug: string,
  digest: string | null | undefined,
  opts: GitHubClientOptions = {},
): Promise<boolean> {
  if (!digest) return false;
  try {
    const path = `/repos/${encodeRepoPath(repoSlug)}/attestations/${encodeURIComponent(digest)}`;
    const res = await fetchGitHubJson<{ attestations?: unknown[] }>(path, opts);
    return Array.isArray(res.data?.attestations) && res.data.attestations.length > 0;
  } catch (err) {
    if (err instanceof GitHubRateLimitError) throw err;
    return false;
  }
}
