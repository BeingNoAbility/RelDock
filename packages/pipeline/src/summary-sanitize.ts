import {
  atxHeadingLevel,
  filterNoiseLines,
  measureVisibleLength,
  stripHtmlPreservingSummary,
} from './summary-filter.js';

const TRAILING_SEPARATORS = new Set(['·', ',', ';', ':', '(', '-', '–', '—', ' ', '\t']);
const EMPTY_QUOTE_CALLOUT_RE = /^>\s*(?:\[![A-Z]{2,16}\])?$/i;

function withImageBang(text: string, idx: number): number {
  return idx > 0 && text.charAt(idx - 1) === '!' ? idx - 1 : idx;
}

function findUnclosedParenLink(text: string): number {
  const sep = text.lastIndexOf('](');
  if (sep === -1 || text.indexOf(')', sep + 2) !== -1) return -1;
  const open = text.lastIndexOf('[', sep);
  return open === -1 ? -1 : withImageBang(text, open);
}

function findBrokenLinkStart(text: string, fullLine: string): number {
  const unclosed = findUnclosedParenLink(text);
  if (unclosed !== -1) return unclosed;
  const open = text.lastIndexOf('[');
  if (open === -1 || text.indexOf(']', open + 1) !== -1) return -1;
  const close = fullLine.indexOf(']', open + 1);
  const isLink =
    close !== -1 && fullLine.startsWith('](', close) && fullLine.indexOf(')', close + 2) !== -1;
  return isLink ? withImageBang(text, open) : -1;
}

function trimTrailingSeparators(value: string): string {
  let end = value.length;
  while (end > 0 && TRAILING_SEPARATORS.has(value.charAt(end - 1))) end -= 1;
  return value.slice(0, end);
}

function truncateSingleLine(line: string, maxChars: number): string {
  if (maxChars <= 3) return line.slice(0, Math.max(0, maxChars));
  const budget = maxChars - 3;
  let head = line.slice(0, budget);
  const lastSpace = head.lastIndexOf(' ');
  if (lastSpace > 0) head = head.slice(0, lastSpace);

  const brokenIdx = findBrokenLinkStart(head, line);
  if (brokenIdx > 0) {
    head = head.slice(0, brokenIdx);
  } else if (brokenIdx === 0) {
    const closeBracket = line.indexOf(']');
    const labelStart = line.startsWith('![') ? 2 : 1;
    const label = closeBracket > labelStart ? line.slice(labelStart, closeBracket) : '';
    head = label.slice(0, budget);
  }

  head = trimTrailingSeparators(head);
  if (!head && brokenIdx === -1) head = line.slice(0, budget).trimEnd();
  return head ? `${head}...` : '';
}

function isRuleLine(line: string): boolean {
  const marker = line.charAt(0);
  if (line.length < 3 || !'-*_='.includes(marker)) return false;
  let count = 0;
  for (const ch of line) {
    if (ch === marker) count += 1;
    else if (ch !== ' ' && ch !== '\t') return false;
  }
  return count >= 3;
}

function isDanglingSetextTail(kept: readonly string[]): boolean {
  if (kept.length < 2) return false;
  const last = (kept[kept.length - 1] ?? '').trim();
  if (!/^(-{3,}|={3,})$/.test(last)) return false;
  const prev = (kept[kept.length - 2] ?? '').trim();
  return prev.length > 0 && !prev.startsWith('#') && !prev.startsWith('|');
}

function shouldDropTailLine(last: string): boolean {
  return (
    !last ||
    atxHeadingLevel(last) > 0 ||
    isRuleLine(last) ||
    EMPTY_QUOTE_CALLOUT_RE.test(last) ||
    findBrokenLinkStart(last, last) !== -1
  );
}

function trimDanglingTail(kept: string[]): void {
  let fenceCount = 0;
  let lastFenceIdx = -1;
  for (let i = 0; i < kept.length; i += 1) {
    if ((kept[i] ?? '').trimStart().startsWith('```')) {
      fenceCount += 1;
      lastFenceIdx = i;
    }
  }
  if (fenceCount % 2 === 1 && lastFenceIdx >= 0) kept.length = lastFenceIdx;

  while (kept.length > 0) {
    if (isDanglingSetextTail(kept)) {
      kept.pop();
      kept.pop();
      continue;
    }
    const last = (kept[kept.length - 1] ?? '').trim();
    if (!shouldDropTailLine(last)) break;
    kept.pop();
  }
}

function collectWithinBudget(
  lines: readonly string[],
  maxVisibleChars: number,
  maxRawChars: number,
): string[] {
  const kept: string[] = [];
  let usedVisible = 0;
  let usedRaw = 0;
  for (const line of lines) {
    const lineVisible = measureVisibleLength(line);
    const sep = kept.length === 0 ? 0 : 1;
    const nextVisible = usedVisible + sep + lineVisible;
    const nextRaw = usedRaw + sep + line.length;
    if (nextVisible > maxVisibleChars || nextRaw > maxRawChars) break;
    kept.push(line);
    usedVisible = nextVisible;
    usedRaw = nextRaw;
  }
  return kept;
}

export function sanitizeReleaseSummary(
  body: string | null | undefined,
  maxVisibleChars = 3000,
  maxRawChars = 6000,
): string {
  if (!body || maxVisibleChars <= 0 || maxRawChars <= 0) return '';
  const stripped = stripHtmlPreservingSummary(body);
  const cleaned = filterNoiseLines(stripped.split('\n')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) return '';

  const lines = cleaned.split('\n');
  const kept = collectWithinBudget(lines, maxVisibleChars, maxRawChars);
  if (kept.length === 0) {
    return truncateSingleLine(lines[0] ?? '', Math.min(maxVisibleChars, maxRawChars));
  }
  trimDanglingTail(kept);
  return kept.join('\n').trim();
}
