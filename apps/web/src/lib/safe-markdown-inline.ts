import { toSafeHttpsUrl } from './safe-url';

export type InlineNode =
  | { type: 'text' | 'strong' | 'code'; text: string }
  | { type: 'em'; value: string }
  | { type: 'link'; label: string; href: string };

const GH_PR_ISSUE_RE = /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/(?:pull|issues)\/(\d+)\/?$/;
const GH_COMPARE_RE =
  /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/compare\/([A-Za-z0-9_.-]+\.\.\.[A-Za-z0-9_.-]+)\/?$/;
const TRAILING_PUNCT = '.,;:!?';
const URL_STOP = ' \t\n\r<>"\'`[]';

type Cursor = {
  text: string; pos: number; nextSep: number; bareUrlSkipUntil: number;
  noCode: boolean; noStrong: boolean; noEmStar: boolean; noEmUnder: boolean;
};

function pushText(out: InlineNode[], text: string): void {
  if (!text) return;
  const prev = out[out.length - 1];
  if (prev?.type === 'text') prev.text += text;
  else out.push({ type: 'text', text });
}

function isAsciiAlnum(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function isSpace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function consumeDelim(c: Cursor, out: InlineNode[], start: number, delim: '`' | '**'): boolean {
  const isCode = delim === '`';
  if ((isCode ? c.noCode : c.noStrong) || !c.text.startsWith(delim, c.pos)) return false;
  const step = delim.length;
  const end = c.text.indexOf(delim, c.pos + step);
  if (end === -1) { c[isCode ? 'noCode' : 'noStrong'] = true; return false; }
  const empty = end === c.pos + step;
  pushText(out, c.text.slice(start, empty ? c.pos + step : c.pos));
  if (!empty) out.push({ type: isCode ? 'code' : 'strong', text: c.text.slice(c.pos + step, end) });
  c.pos = empty ? c.pos + step : end + step;
  return true;
}

function findClosingEm(text: string, from: number, delim: '*' | '_'): number {
  let idx = text.indexOf(delim, from);
  while (idx !== -1) {
    const prev = text.charAt(idx - 1);
    const next = text.charAt(idx + 1);
    if (prev !== delim && !isSpace(prev) && next !== delim && !isAsciiAlnum(next)) return idx;
    idx = text.indexOf(delim, idx + 1);
  }
  return -1;
}

function consumeEm(c: Cursor, out: InlineNode[], start: number, delim: '*' | '_'): boolean {
  const flag = delim === '*' ? 'noEmStar' : 'noEmUnder';
  if (c[flag]) return false;
  const prev = c.pos > 0 ? c.text.charAt(c.pos - 1) : '';
  const next = c.text.charAt(c.pos + 1);
  if (!next || prev === delim || isAsciiAlnum(prev) || next === delim || isSpace(next)) return false;
  const end = findClosingEm(c.text, c.pos + 2, delim);
  if (end === -1) { c[flag] = true; return false; }
  pushText(out, c.text.slice(start, c.pos));
  out.push({ type: 'em', value: c.text.slice(c.pos + 1, end) });
  c.pos = end + 1;
  return true;
}

function findLinkBounds(c: Cursor, labelStart: number): [number, number] | null {
  if (c.nextSep !== -1 && c.nextSep < labelStart) c.nextSep = c.text.indexOf('](', labelStart);
  if (c.nextSep === -1) return null;
  const nested = c.text.indexOf('[', labelStart);
  if ((nested !== -1 && nested < c.nextSep) || c.text.indexOf(']', labelStart) < c.nextSep) return null;
  const closeParen = c.text.indexOf(')', c.nextSep + 2);
  if (closeParen !== -1) return [c.nextSep, closeParen];
  c.nextSep = -1;
  return null;
}

function consumeBadge(c: Cursor, out: InlineNode[], start: number): boolean {
  const inner = c.text.startsWith('[![', c.pos) ? findLinkBounds(c, c.pos + 3) : null;
  if (!inner || !c.text.startsWith('](', inner[1] + 1)) return false;
  const close = c.text.indexOf(')', inner[1] + 3);
  if (close === -1) { c.nextSep = -1; return false; }
  pushText(out, c.text.slice(start, c.pos));
  c.pos = close + 1;
  return true;
}

function consumeLink(c: Cursor, out: InlineNode[], start: number): boolean {
  if (consumeBadge(c, out, start)) return true;
  const isImg = c.text.startsWith('![', c.pos);
  if (!isImg && c.text.charAt(c.pos) !== '[') return false;
  const labelStart = c.pos + (isImg ? 2 : 1);
  const bounds = findLinkBounds(c, labelStart);
  if (!bounds) return false;
  pushText(out, c.text.slice(start, c.pos));
  c.pos = bounds[1] + 1;
  if (isImg) return true;
  const label = c.text.slice(labelStart, bounds[0]).trim();
  const href = toSafeHttpsUrl(c.text.slice(bounds[0] + 2, bounds[1]));
  if (href && label) out.push({ type: 'link', label, href });
  else if (label) pushText(out, label);
  return true;
}

function trimBareUrlEnd(raw: string): string {
  let end = raw.length;
  let balance = 0;
  for (const ch of raw) if (ch === '(') balance += 1; else if (ch === ')') balance -= 1;
  while (end > 8) {
    const ch = raw.charAt(end - 1);
    if (TRAILING_PUNCT.includes(ch)) end -= 1;
    else if (ch === ')' && balance < 0) { balance += 1; end -= 1; }
    else break;
  }
  return raw.slice(0, end);
}

function formatBareUrlLabel(safeHref: string, rawUrl: string): string {
  const parsed = new URL(safeHref);
  if (parsed.hostname !== 'github.com' || parsed.port || parsed.search || parsed.hash) return rawUrl;
  const pr = GH_PR_ISSUE_RE.exec(parsed.pathname);
  if (pr?.[1]) return `#${pr[1]}`;
  const cmp = GH_COMPARE_RE.exec(parsed.pathname);
  return cmp?.[1] ? cmp[1] : rawUrl;
}

function consumeBareUrl(c: Cursor, out: InlineNode[], start: number): boolean {
  if (c.pos < c.bareUrlSkipUntil || !c.text.startsWith('https://', c.pos)) return false;
  if (c.pos > 0 && isAsciiAlnum(c.text.charAt(c.pos - 1))) return false;
  let end = c.pos + 8;
  while (end < c.text.length && !URL_STOP.includes(c.text.charAt(end))) end += 1;
  const candidate = trimBareUrlEnd(c.text.slice(c.pos, end));
  const safeHref = toSafeHttpsUrl(candidate);
  if (!safeHref) { c.bareUrlSkipUntil = end; return false; }
  pushText(out, c.text.slice(start, c.pos));
  out.push({ type: 'link', label: formatBareUrlLabel(safeHref, candidate), href: safeHref });
  c.pos += candidate.length;
  return true;
}

function tryConsume(c: Cursor, out: InlineNode[], start: number): boolean {
  switch (c.text.charAt(c.pos)) {
    case '`': return consumeDelim(c, out, start, '`');
    case '*': return consumeDelim(c, out, start, '**') || consumeEm(c, out, start, '*');
    case '_': return consumeEm(c, out, start, '_');
    case '[':
    case '!': return consumeLink(c, out, start);
    case 'h': return consumeBareUrl(c, out, start);
    default: return false;
  }
}

export function parseInlines(text: string): InlineNode[] {
  const out: InlineNode[] = [];
  const c: Cursor = {
    text, pos: 0, nextSep: text.indexOf(']('), bareUrlSkipUntil: 0,
    noCode: false, noStrong: false, noEmStar: false, noEmUnder: false,
  };
  let start = 0;
  while (c.pos < text.length) {
    if (tryConsume(c, out, start)) start = c.pos;
    else c.pos += 1;
  }
  pushText(out, text.slice(start));
  return out;
}
