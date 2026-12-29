import { describe, expect, it } from 'vitest';
import {
  GitHubRateLimitError,
  checkArtifactAttestation,
  fetchGitHubRepo,
  fetchLatestRelease,
  type FetchLike,
} from '../src/index.js';

describe('github-client (403 rate-limit vs 403 forbidden vs 404 distinction)', () => {
  it('throws GitHubRateLimitError on HTTP 403 with x-ratelimit-remaining: 0', async () => {
    const rateLimitedFetch: FetchLike = async () =>
      new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: 403,
        headers: {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': '1775050000',
        },
      });

    await expect(
      fetchGitHubRepo('localsend/localsend', { fetchImpl: rateLimitedFetch }),
    ).rejects.toBeInstanceOf(GitHubRateLimitError);

    try {
      await fetchLatestRelease('localsend/localsend', { fetchImpl: rateLimitedFetch });
      expect.unreachable('should have thrown GitHubRateLimitError');
    } catch (err) {
      expect(err).toBeInstanceOf(GitHubRateLimitError);
      expect((err as GitHubRateLimitError).status).toBe(403);
      expect((err as GitHubRateLimitError).resetAt).toBe(new Date(1775050000 * 1000).toISOString());
    }

    await expect(
      checkArtifactAttestation('localsend/localsend', `sha256:${'a'.repeat(64)}`, {
        fetchImpl: rateLimitedFetch,
      }),
    ).rejects.toBeInstanceOf(GitHubRateLimitError);
  });

  it('throws GitHubRateLimitError on HTTP 429 secondary rate limits', async () => {
    const secondaryLimitFetch: FetchLike = async () =>
      new Response('Too Many Requests', { status: 429, headers: { 'retry-after': '60' } });
    await expect(
      fetchGitHubRepo('localsend/localsend', { fetchImpl: secondaryLimitFetch }),
    ).rejects.toBeInstanceOf(GitHubRateLimitError);
  });

  it('distinguishes non-rate-limit 403 Forbidden from 404 Not Found', async () => {
    const calls: string[] = [];
    const forbiddenFetch: FetchLike = async (input) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ message: 'Resource not accessible' }), {
        status: 403,
        headers: { 'x-ratelimit-remaining': '4999' },
      });
    };

    await expect(
      fetchLatestRelease('owner/private', { fetchImpl: forbiddenFetch }),
    ).rejects.toThrow(/forbidden \(HTTP 403\)/i);
    // Must NOT fall back to /releases?per_page=1 on 403!
    expect(calls).toHaveLength(1);

    const notFoundFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/releases/latest')) {
        return new Response(null, { status: 404 });
      }
      if (url.includes('/releases?per_page=1')) {
        return new Response(
          JSON.stringify([
            {
              id: 42,
              tag_name: 'v0.1.0-beta.1',
              published_at: '2026-04-01T00:00:00Z',
              html_url: 'https://github.com/owner/app/releases/tag/v0.1.0-beta.1',
              prerelease: true,
              assets: [],
            },
          ]),
          { status: 200 },
        );
      }
      return new Response(null, { status: 404 });
    };

    const release = await fetchLatestRelease('owner/app', { fetchImpl: notFoundFetch });
    expect(release.tag).toBe('v0.1.0-beta.1');
    expect(
      await checkArtifactAttestation('owner/app', `sha256:${'a'.repeat(64)}`, {
        fetchImpl: notFoundFetch,
      }),
    ).toBe(false);
  });

  it('extracts ownerType (Organization vs User) and defaults fail-closed to User when absent', async () => {
    const orgRepo = await fetchGitHubRepo('localsend/localsend', {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            id: 101,
            full_name: 'localsend/localsend',
            owner: {
              id: 202,
              type: 'Organization',
              avatar_url: 'https://avatars.githubusercontent.com/u/202?v=4',
            },
          }),
          { status: 200 },
        ),
    });
    expect(orgRepo.ownerType).toBe('Organization');

    const userRepo = await fetchGitHubRepo('exelban/stats', {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            id: 102,
            full_name: 'exelban/stats',
            owner: {
              id: 203,
              type: 'User',
              avatar_url: 'https://avatars.githubusercontent.com/u/203?v=4',
            },
          }),
          { status: 200 },
        ),
    });
    expect(userRepo.ownerType).toBe('User');

    const missingTypeRepo = await fetchGitHubRepo('mystery/app', {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            id: 103,
            full_name: 'mystery/app',
            owner: {
              id: 204,
              avatar_url: 'https://avatars.githubusercontent.com/u/204?v=4',
            },
          }),
          { status: 200 },
        ),
    });
    expect(missingTypeRepo.ownerType).toBe('User');
  });
});
