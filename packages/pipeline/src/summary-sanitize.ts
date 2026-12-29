const TRAILING_SEPARATORS = new Set(['·', ',', ';', ':', '(', '-', '–', '—', ' ', '\t']);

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
    close !== -1 &&
    fullLine.startsWith('](', close) &&
    fullLine.indexOf(')', close + 2) !== -1;
  return isLink ? withImageBang(text, open) : -1;
}

function trimTrailingSeparators(value: string): string {
  let end = value.length;
  while (end > 0 && TRAILING_SEPARATORS.has(value.charAt(end - 1))) {
    end -= 1;
  }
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
  if (!head && brokenIdx === -1) {
    head = line.slice(0, budget).trimEnd();
  }
  return head ? `${head}...` : '';
}

function isTableDividerLine(line: string): boolean {
  if (!line.startsWith('|')) return false;
  let hasDash = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line.charAt(i);
    if (ch === '-') hasDash = true;
    else if (ch !== '|' && ch !== ':' && ch !== ' ' && ch !== '\t') return false;
  }
  return hasDash;
}

function isRuleLine(line: string): boolean {
  if (line.length < 3) return false;
  const marker = line.charAt(0);
  if (marker !== '-' && marker !== '*' && marker !== '_' && marker !== '=') return false;
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line.charAt(i);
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

function shouldDropTailLine(last: string, nextDropped: string | undefined): boolean {
  if (!last || /^#{1,6}\s+/.test(last) || isRuleLine(last)) return true;
  if (last.startsWith('|')) {
    if (!last.endsWith('|') || isTableDividerLine(last)) return true;
    if (nextDropped && isTableDividerLine(nextDropped.trim())) return true;
  }
  return findBrokenLinkStart(last, last) !== -1;
}

function trimTruncatedTail(kept: string[], nextDroppedLine: string | undefined): void {
  let fenceCount = 0;
  let lastFenceIdx = -1;
  for (let i = 0; i < kept.length; i += 1) {
    if ((kept[i] ?? '').trimStart().startsWith('```')) {
      fenceCount += 1;
      lastFenceIdx = i;
    }
  }
  if (fenceCount % 2 === 1 && lastFenceIdx >= 0) {
    kept.length = lastFenceIdx;
  }

  let nextDropped = nextDroppedLine;
  while (kept.length > 0) {
    if (isDanglingSetextTail(kept)) {
      kept.pop();
      kept.pop();
      nextDropped = undefined;
      continue;
    }
    const last = (kept[kept.length - 1] ?? '').trim();
    if (!shouldDropTailLine(last, nextDropped)) break;
    kept.pop();
    nextDropped = last;
  }
}

export function sanitizeReleaseSummary(
  body: string | null | undefined,
  maxChars = 700,
): string {
  if (!body || maxChars <= 0) return '';
  const cleaned = body
    .replace(/<[^>]{1,200}>/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => (line.trim() === '' ? '' : line.trimEnd()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned || cleaned.length <= maxChars) return cleaned;

  const lines = cleaned.split('\n');
  const kept: string[] = [];
  let used = 0;
  let nextIdx = lines.length;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const nextLen = kept.length === 0 ? line.length : used + 1 + line.length;
    if (nextLen > maxChars) {
      nextIdx = i;
      break;
    }
    kept.push(line);
    used = nextLen;
  }

  if (kept.length === 0) {
    return truncateSingleLine(lines[0] ?? '', maxChars);
  }
  trimTruncatedTail(kept, lines[nextIdx]);
  return kept.join('\n').trim();
}
