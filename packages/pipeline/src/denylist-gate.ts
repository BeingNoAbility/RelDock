import type { AppRegistryEntry, Denylist } from '@reldock/schema';
import type { DenylistCheckHit, GitHubRepoMetadata } from './types.js';

export class DenylistBlockedError extends Error {
  readonly hits: readonly DenylistCheckHit[];

  constructor(hits: readonly DenylistCheckHit[]) {
    const summary = hits
      .map((h) => `${h.id} (${h.repo}) [${h.stage}]: ${h.reasons.join(', ')}`)
      .join('; ');
    super(`Compliance denylist blocked sync: ${summary}`);
    this.name = 'DenylistBlockedError';
    this.hits = hits;
  }
}

function isAsciiWordChar(code: number): boolean {
  return (code >= 48 && code <= 57) || (code >= 97 && code <= 122);
}

function isPureAscii(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      return false;
    }
  }
  return true;
}

/**
 * Linear-time, ReDoS-safe word-boundary keyword check (no RegExp compilation).
 */
export function matchesKeywordSafe(haystack: string, keyword: string): boolean {
  const needle = keyword.trim().toLowerCase();
  if (!needle) {
    return false;
  }
  const lower = haystack.toLowerCase();
  if (!isPureAscii(needle)) {
    return lower.includes(needle);
  }
  let pos = lower.indexOf(needle);
  while (pos !== -1) {
    const beforeOk = pos === 0 || !isAsciiWordChar(lower.charCodeAt(pos - 1));
    const afterIdx = pos + needle.length;
    const afterOk = afterIdx >= lower.length || !isAsciiWordChar(lower.charCodeAt(afterIdx));
    if (beforeOk && afterOk) {
      return true;
    }
    pos = lower.indexOf(needle, pos + 1);
  }
  return false;
}

function matchesRepoRule(repo: string, rule: string): boolean {
  const normRepo = repo.trim().toLowerCase();
  const normRule = rule.trim().toLowerCase();
  if (!normRule) {
    return false;
  }
  if (normRule.endsWith('/*')) {
    return normRepo.startsWith(normRule.slice(0, -1));
  }
  return normRepo === normRule;
}

function isAllowlisted(repo: string, denylist: Denylist): boolean {
  const target = repo.toLowerCase();
  return (denylist.allowedRepos ?? []).some((allowed) => allowed.toLowerCase() === target);
}

function scanCorpus(
  repo: string,
  corpus: string,
  topics: readonly string[],
  denylist: Denylist,
): string[] {
  const reasons: string[] = [];
  for (const rule of denylist.blockedRepos) {
    if (matchesRepoRule(repo, rule)) {
      reasons.push(`blockedRepo:${rule}`);
    }
  }
  for (const kw of denylist.blockedKeywords) {
    if (matchesKeywordSafe(corpus, kw)) {
      reasons.push(`blockedKeyword:${kw}`);
    }
  }
  const topicSet = new Set(topics.map((t) => t.trim().toLowerCase()));
  for (const blockedTopic of denylist.blockedTopics) {
    if (topicSet.has(blockedTopic.trim().toLowerCase())) {
      reasons.push(`blockedTopic:${blockedTopic}`);
    }
  }
  return reasons;
}

export function checkRegistryEntryDenylist(
  entry: AppRegistryEntry,
  denylist: Denylist,
): DenylistCheckHit | null {
  if (isAllowlisted(entry.repo, denylist)) {
    return null;
  }
  const corpus = [entry.id, entry.repo, entry.name, entry.i18n.en, entry.i18n.zh].join(' ');
  const reasons = scanCorpus(entry.repo, corpus, entry.categories, denylist);
  if (reasons.length === 0) {
    return null;
  }
  return { id: entry.id, repo: entry.repo, stage: 'registry', reasons };
}

export function checkGitHubRepoDenylist(
  entry: AppRegistryEntry,
  repoMeta: GitHubRepoMetadata,
  denylist: Denylist,
): DenylistCheckHit | null {
  if (isAllowlisted(entry.repo, denylist) || isAllowlisted(repoMeta.fullName, denylist)) {
    return null;
  }
  const corpus = [repoMeta.fullName, repoMeta.description].join(' ');
  const reasons = scanCorpus(repoMeta.fullName, corpus, repoMeta.topics, denylist);
  if (reasons.length === 0) {
    return null;
  }
  return { id: entry.id, repo: repoMeta.fullName, stage: 'github', reasons };
}

export function assertRegistryDenylistClean(
  entries: readonly AppRegistryEntry[],
  denylist: Denylist,
): void {
  const hits: DenylistCheckHit[] = [];
  for (const entry of entries) {
    const hit = checkRegistryEntryDenylist(entry, denylist);
    if (hit) {
      hits.push(hit);
    }
  }
  if (hits.length > 0) {
    throw new DenylistBlockedError(hits);
  }
}
