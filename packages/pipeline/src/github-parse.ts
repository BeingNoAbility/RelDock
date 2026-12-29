import { DigestStringSchema, type RawReleaseAsset } from '@reldock/schema';
import type { GitHubReleaseData, GitHubRepoMetadata } from './types.js';

export interface RawGitHubAsset {
  id?: number;
  name?: string;
  browser_download_url?: string;
  size?: number;
  content_type?: string;
  digest?: string | null;
  updated_at?: string;
}

export interface RawGitHubRelease {
  id: number;
  tag_name: string;
  name?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  html_url: string;
  prerelease?: boolean;
  body?: string | null;
  immutable?: boolean;
  assets?: RawGitHubAsset[];
}

export interface RawGitHubRepo {
  id: number;
  full_name: string;
  description?: string | null;
  topics?: string[];
  homepage?: string | null;
  archived?: boolean;
  owner: { id: number; type?: string; avatar_url: string };
  license?: { spdx_id?: string | null } | null;
}

export function sanitizeHomepage(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function sanitizeReleaseSummary(body: string | null | undefined): string {
  if (!body) return '';
  const stripped = body
    .replace(/<[^>]{1,200}>/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return stripped.length > 600 ? `${stripped.slice(0, 597)}...` : stripped;
}

export function mapRawAsset(raw: RawGitHubAsset): RawReleaseAsset | null {
  if (!raw.name || !raw.browser_download_url || typeof raw.size !== 'number') return null;
  const parsedDigest = raw.digest ? DigestStringSchema.safeParse(raw.digest) : null;
  return {
    ...(typeof raw.id === 'number' && raw.id > 0 ? { id: raw.id } : {}),
    name: raw.name,
    browserDownloadUrl: raw.browser_download_url,
    size: raw.size,
    ...(raw.content_type ? { contentType: raw.content_type } : {}),
    digest: parsedDigest?.success ? parsedDigest.data : null,
    ...(raw.updated_at ? { updatedAt: raw.updated_at } : {}),
  };
}

export function mapRepoMetadata(raw: RawGitHubRepo): GitHubRepoMetadata {
  return {
    id: raw.id,
    ownerId: raw.owner.id,
    ownerType: raw.owner.type ?? 'User',
    ownerAvatarUrl: raw.owner.avatar_url,
    fullName: raw.full_name,
    description: raw.description ?? '',
    topics: raw.topics ?? [],
    homepage: sanitizeHomepage(raw.homepage),
    licenseSpdxId: raw.license?.spdx_id ?? null,
    archived: Boolean(raw.archived),
  };
}

export function mapReleaseData(
  release: RawGitHubRelease,
  assets: RawReleaseAsset[],
): GitHubReleaseData {
  return {
    id: release.id,
    tag: release.tag_name,
    name: release.name ?? release.tag_name,
    publishedAt: release.published_at ?? release.created_at ?? new Date().toISOString(),
    htmlUrl: release.html_url,
    prerelease: Boolean(release.prerelease),
    body: release.body ?? '',
    immutable: Boolean(release.immutable),
    assets,
  };
}
