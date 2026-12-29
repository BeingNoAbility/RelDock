const BOUNDED_SUMMARY_RE = /<summary\b[^>]{0,80}>([^<]{0,120})<\/summary>/gi;
const PLACEHOLDER_SUMMARY_RE = /^(?:changelog|details|more|show more|expand|click to expand)$/i;
const GH_PR_ISSUE_RE = /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/(?:pull|issues)\/(\d+)\/?$/;
const GH_COMPARE_RE =
  /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/compare\/([A-Za-z0-9_.-]+\.\.\.[A-Za-z0-9_.-]+)\/?$/;
const TRAILING_PUNCT = '.,;:!?)';
const URL_STOP = ' \t\n\r<>"\'`[]';

export function stripHtmlPreservingSummary(body: string): string {
  const cleaned = body.replace(BOUNDED_SUMMARY_RE, (_m, inner: string) =>
    PLACEHOLDER_SUMMARY_RE.test(inner.trim().replace(/\s+/g, ' ')) ? '' : inner,
  );
  return cleaned.replace(/<[^>]{1,200}>/g, ' ').replace(/\r\n?/g, '\n');
}

function skipSpaces(text: string, start: number): number {
  let pos = start;
  while (pos < text.length && (text.charAt(pos) === ' ' || text.charAt(pos) === '\t')) pos += 1;
  return pos;
}

function findCloseParen(text: string, openIdx: number): number {
  if (text.charAt(openIdx) !== '(') return -1;
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (ch === '(') depth += 1;
    else if (ch === ')' && --depth === 0) return i;
  }
  return -1;
}

function skipImageToken(text: string, pos: number): number {
  if (!text.startsWith('![', pos)) return -1;
  const closeBracket = text.indexOf(']', pos + 2);
  if (closeBracket === -1) return -1;
  const closeParen = findCloseParen(text, closeBracket + 1);
  return closeParen === -1 ? -1 : closeParen + 1;
}

function skipMediaToken(text: string, pos: number): number {
  if (text.startsWith('![', pos)) return skipImageToken(text, pos);
  if (text.charAt(pos) !== '[') return -1;
  let cur = skipImageToken(text, skipSpaces(text, pos + 1));
  if (cur === -1) return -1;
  cur = skipSpaces(text, cur);
  if (text.charAt(cur) !== ']') return -1;
  const closeParen = findCloseParen(text, cur + 1);
  return closeParen === -1 ? -1 : closeParen + 1;
}

function isPureMediaLine(trimmed: string): boolean {
  let pos = 0;
  let count = 0;
  while (pos < trimmed.length) {
    pos = skipSpaces(trimmed, pos);
    if (pos >= trimmed.length) break;
    const next = skipMediaToken(trimmed, pos);
    if (next === -1) return false;
    pos = next;
    count += 1;
  }
  return count > 0;
}

export function atxHeadingLevel(trimmed: string): number {
  let n = 0;
  while (n < 6 && trimmed.charAt(n) === '#') n += 1;
  const next = trimmed.charAt(n);
  return n > 0 && (next === ' ' || next === '\t') ? n : 0;
}

function popEmptiedHeadings(out: string[], incomingLevel: number): void {
  let maxParent = 7;
  while (out.length > 0) {
    let idx = out.length - 1;
    while (idx >= 0 && out[idx] === '') idx -= 1;
    if (idx < 0) break;
    const prevLevel = atxHeadingLevel((out[idx] ?? '').trim());
    if (prevLevel === 0 || prevLevel < incomingLevel || prevLevel >= maxParent) break;
    out.length = idx;
    maxParent = prevLevel;
  }
}

function isDuplicateOfPrevHeading(out: readonly string[], trimmed: string): boolean {
  let idx = out.length - 1;
  while (idx >= 0 && out[idx] === '') idx -= 1;
  const prev = idx >= 0 ? (out[idx] ?? '').trim() : '';
  const prevLevel = atxHeadingLevel(prev);
  if (prevLevel === 0) return false;
  const norm = prev.slice(prevLevel).replace(/\s+/g, '').toLowerCase();
  return norm.length > 0 && norm === trimmed.replace(/\s+/g, '').toLowerCase();
}

export function filterNoiseLines(rawLines: readonly string[]): string[] {
  const out: string[] = [];
  let droppedSinceContent = false;
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      continue;
    }
    if (trimmed.startsWith('|') || isPureMediaLine(trimmed)) { droppedSinceContent = true; continue; }
    const level = atxHeadingLevel(trimmed);
    if (level === 0 && isDuplicateOfPrevHeading(out, trimmed)) continue;
    if (level > 0 && droppedSinceContent) popEmptiedHeadings(out, level);
    out.push(line.trimEnd());
    droppedSinceContent = false;
  }
  return out;
}

function measurePlainLink(line: string, pos: number, nextSep: number): [number, number] | null {
  if (line.charAt(pos) !== '[' || nextSep <= pos) return null;
  const nested = line.indexOf('[', pos + 1);
  if ((nested !== -1 && nested < nextSep) || line.indexOf(']', pos + 1) < nextSep) return null;
  const closeParen = findCloseParen(line, nextSep + 1);
  return closeParen === -1 ? null : [closeParen + 1, nextSep - pos - 1];
}

function trimGithubUrlEnd(line: string, start: number): number {
  let end = start + 19;
  while (end < line.length && !URL_STOP.includes(line.charAt(end))) end += 1;
  while (end > start + 19 && TRAILING_PUNCT.includes(line.charAt(end - 1))) end -= 1;
  return end;
}

function shortGithubUrlLen(rawUrl: string): number | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname !== 'github.com' || parsed.port || parsed.search || parsed.hash) return null;
    const pr = GH_PR_ISSUE_RE.exec(parsed.pathname);
    if (pr?.[1]) return pr[1].length + 1;
    const cmp = GH_COMPARE_RE.exec(parsed.pathname);
    return cmp?.[1] ? cmp[1].length : null;
  } catch {
    return null;
  }
}

function consumeBracketMeasure(line: string, pos: number, nextSep: number): [number, number] | null {
  if (nextSep === -1) return null;
  const mediaEnd = skipMediaToken(line, pos);
  return mediaEnd !== -1 ? [mediaEnd, 0] : measurePlainLink(line, pos, nextSep);
}

export function measureVisibleLength(line: string): number {
  let len = 0;
  let pos = 0;
  let nextSep = line.indexOf('](');
  while (pos < line.length) {
    const ch = line.charAt(pos);
    if (ch === '!' || ch === '[') {
      if (nextSep !== -1 && nextSep < pos) nextSep = line.indexOf('](', pos);
      const token = consumeBracketMeasure(line, pos, nextSep);
      if (token) { pos = token[0]; len += token[1]; continue; }
    } else if (ch === 'h' && line.startsWith('https://github.com/', pos)) {
      const end = trimGithubUrlEnd(line, pos);
      const shortLen = shortGithubUrlLen(line.slice(pos, end));
      if (shortLen !== null) { pos = end; len += shortLen; continue; }
    }
    len += 1;
    pos += 1;
  }
  return len;
}
