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
  const isLink = close !== -1 && fullLine.startsWith('](', close) && fullLine.indexOf(')', close + 2) !== -1;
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
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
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

function atxHeadingLevel(trimmed: string): number {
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

function filterNoiseLines(rawLines: readonly string[]): string[] {
  const out: string[] = [];
  let droppedSinceContent = false;
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      continue;
    }
    if (trimmed.startsWith('|') || isPureMediaLine(trimmed)) {
      droppedSinceContent = true;
      continue;
    }
    const level = atxHeadingLevel(trimmed);
    if (level > 0 && droppedSinceContent) popEmptiedHeadings(out, level);
    out.push(line.trimEnd());
    droppedSinceContent = false;
  }
  return out;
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
  return !last || atxHeadingLevel(last) > 0 || isRuleLine(last) || findBrokenLinkStart(last, last) !== -1;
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

export function sanitizeReleaseSummary(body: string | null | undefined, maxChars = 850): string {
  if (!body || maxChars <= 0) return '';
  const stripped = body.replace(/<[^>]{1,200}>/g, ' ').replace(/\r\n?/g, '\n');
  const cleaned = filterNoiseLines(stripped.split('\n')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) return '';

  const lines = cleaned.split('\n');
  const kept: string[] = [];
  let used = 0;
  for (const line of lines) {
    const nextLen = kept.length === 0 ? line.length : used + 1 + line.length;
    if (nextLen > maxChars) break;
    kept.push(line);
    used = nextLen;
  }

  if (kept.length === 0) return truncateSingleLine(lines[0] ?? '', maxChars);
  trimDanglingTail(kept);
  return kept.join('\n').trim();
}
