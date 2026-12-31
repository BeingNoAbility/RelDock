export interface SearchableApp {
  name: string;
  id: string;
  repo?: string;
  desc: string;
  alternativesTo: readonly string[];
}

export interface SearchMatchResult {
  matched: boolean;
  score: number;
  matchedAlternative: string | null;
}

type MatchKind = 'exact' | 'prefix' | 'substring' | 'fuzzy1' | 'fuzzy2';
type FieldBucket = 'primary' | 'alt' | 'repo' | 'desc';

const FIELD_SCORES: Record<FieldBucket, Record<MatchKind, number>> = {
  primary: { exact: 100, prefix: 85, substring: 70, fuzzy1: 58, fuzzy2: 50 },
  alt: { exact: 44, prefix: 40, substring: 36, fuzzy1: 30, fuzzy2: 26 },
  repo: { exact: 22, prefix: 20, substring: 18, fuzzy1: 15, fuzzy2: 13 },
  desc: { exact: 10, prefix: 9, substring: 8, fuzzy1: 5, fuzzy2: 3 },
};

const WORD_SPLIT_RE = /[^\p{L}\p{N}]+/u;
const COMPACT_STRIP_RE = /[^\p{L}\p{N}]+/gu;

function isSwap(a: string, b: string, i: number, j: number): boolean {
  return (
    i > 1 &&
    j > 1 &&
    a.charCodeAt(i - 1) === b.charCodeAt(j - 2) &&
    a.charCodeAt(i - 2) === b.charCodeAt(j - 1)
  );
}

export function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev2 = new Array<number>(n + 1).fill(0);
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let curr = new Array<number>(n + 1).fill(0);

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    let rowMin = i;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = ai === b.charCodeAt(j - 1) ? 0 : 1;
      let val = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
      if (isSwap(a, b, i, j)) val = Math.min(val, prev2[j - 2]! + 1);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    [prev2, prev, curr] = [prev, curr, prev2];
  }
  return prev[n]!;
}

function findFuzzyKind(token: string, candidates: readonly string[]): MatchKind | null {
  const maxDist = token.length < 4 ? 0 : token.length <= 5 ? 1 : 2;
  if (maxDist === 0) return null;

  let best = maxDist + 1;
  for (const candidate of candidates) {
    if (!candidate) continue;
    const dist = boundedEditDistance(token, candidate, maxDist);
    if (dist < best) {
      best = dist;
      if (best === 1) break;
    }
  }
  if (best > maxDist) return null;
  return best === 1 ? 'fuzzy1' : 'fuzzy2';
}

function matchDirect(
  token: string,
  text: string,
  words: readonly string[],
  compact: string,
): MatchKind | null {
  if (text === token || compact === token) return 'exact';
  if (text.startsWith(token) || compact.startsWith(token) || words.some((w) => w.startsWith(token))) {
    return 'prefix';
  }
  if (text.includes(token) || (token.length >= 4 && compact.includes(token))) {
    return 'substring';
  }
  return null;
}

function matchField(token: string, raw: string | undefined, allowCompact: boolean): MatchKind | null {
  const text = raw?.trim().toLowerCase() ?? '';
  if (!text) return null;
  const compact = allowCompact ? text.replace(COMPACT_STRIP_RE, '') : '';
  const words = text.split(WORD_SPLIT_RE).filter(Boolean);
  const direct = matchDirect(token, text, words, compact);
  if (direct) return direct;
  const candidates = compact && compact !== words[0] ? [...words, compact] : words;
  return findFuzzyKind(token, candidates);
}

function scoreKind(bucket: FieldBucket, kind: MatchKind | null): number {
  return kind ? FIELD_SCORES[bucket][kind] : 0;
}

interface AltTracker {
  alt: string;
  hits: Set<number>;
  score: number;
}

function pickMatchedAlternative(
  trackers: readonly AltTracker[],
  primaryFlags: readonly boolean[],
): string | null {
  if (primaryFlags.every(Boolean)) return null;
  let best: AltTracker | null = null;
  for (const tracker of trackers) {
    if (tracker.hits.size === 0) continue;
    const better =
      !best ||
      tracker.hits.size > best.hits.size ||
      (tracker.hits.size === best.hits.size && tracker.score > best.score);
    if (better) best = tracker;
  }
  if (!best) return null;
  for (let i = 0; i < primaryFlags.length; i += 1) {
    if (primaryFlags[i] && !best.hits.has(i)) return null;
  }
  return best.alt;
}

function computeWholeQueryBonus(app: SearchableApp, tokens: readonly string[]): number {
  if (tokens.length < 2) return 0;
  const compactQuery = tokens.join('').replace(COMPACT_STRIP_RE, '');
  if (!compactQuery) return 0;
  const exact =
    matchField(compactQuery, app.name, true) === 'exact' ||
    matchField(compactQuery, app.id, true) === 'exact';
  return exact ? 20 : 0;
}

export function matchApp(app: SearchableApp, rawQuery: string): SearchMatchResult {
  const tokens = rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { matched: true, score: 0, matchedAlternative: null };

  const trackers: AltTracker[] = app.alternativesTo.map((alt) => ({ alt, hits: new Set(), score: 0 }));
  const primaryFlags: boolean[] = [];
  let totalScore = 0;

  for (const [i, token] of tokens.entries()) {
    const primaryScore = Math.max(
      scoreKind('primary', matchField(token, app.name, true)),
      scoreKind('primary', matchField(token, app.id, true)),
    );
    const repoScore = scoreKind('repo', matchField(token, app.repo, false));
    const descScore = scoreKind('desc', matchField(token, app.desc, false));
    let bestAltScore = 0;
    for (const tracker of trackers) {
      const altScore = scoreKind('alt', matchField(token, tracker.alt, true));
      if (altScore > 0) {
        tracker.hits.add(i);
        tracker.score += altScore;
        if (altScore > bestAltScore) bestAltScore = altScore;
      }
    }
    const tokenScore = Math.max(primaryScore, bestAltScore, repoScore, descScore);
    if (tokenScore === 0) return { matched: false, score: 0, matchedAlternative: null };
    primaryFlags.push(primaryScore > 0 || repoScore > 0);
    totalScore += tokenScore;
  }

  return {
    matched: true,
    score: totalScore + computeWholeQueryBonus(app, tokens),
    matchedAlternative: pickMatchedAlternative(trackers, primaryFlags),
  };
}
