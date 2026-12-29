import { toSafeHttpsUrl } from './safe-url';

export const MAX_MARKDOWN_INPUT = 2000;

export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; label: string; href: string };

export type BlockNode =
  | { type: 'heading'; inlines: InlineNode[] }
  | { type: 'list'; items: InlineNode[][] }
  | { type: 'quote'; inlines: InlineNode[] }
  | { type: 'paragraph'; inlines: InlineNode[] };

const CALLOUTS = new Set(['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']);

type Cursor = { text: string; pos: number; nextSep: number; noCode: boolean; noStrong: boolean };
type State = { blocks: BlockNode[]; para: string[]; list: InlineNode[][]; quote: string[] };

function pushText(out: InlineNode[], text: string): void {
  if (!text) return;
  const prev = out[out.length - 1];
  if (prev?.type === 'text') prev.text += text;
  else out.push({ type: 'text', text });
}

function consumeDelim(c: Cursor, out: InlineNode[], start: number, delim: '`' | '**'): boolean {
  const isCode = delim === '`';
  if ((isCode ? c.noCode : c.noStrong) || !c.text.startsWith(delim, c.pos)) return false;
  const step = delim.length;
  const end = c.text.indexOf(delim, c.pos + step);
  if (end === -1) {
    if (isCode) c.noCode = true;
    else c.noStrong = true;
    return false;
  }
  const empty = end === c.pos + step;
  pushText(out, c.text.slice(start, empty ? c.pos + step : c.pos));
  if (!empty) out.push({ type: isCode ? 'code' : 'strong', text: c.text.slice(c.pos + step, end) });
  c.pos = empty ? c.pos + step : end + step;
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

function consumeLink(c: Cursor, out: InlineNode[], start: number): boolean {
  const isImg = c.text.startsWith('![', c.pos);
  if (!isImg && c.text.charAt(c.pos) !== '[') return false;
  const labelStart = c.pos + (isImg ? 2 : 1);
  const bounds = findLinkBounds(c, labelStart);
  if (!bounds) return false;
  pushText(out, c.text.slice(start, c.pos));
  const label = c.text.slice(labelStart, bounds[0]).trim();
  const href = isImg ? null : toSafeHttpsUrl(c.text.slice(bounds[0] + 2, bounds[1]));
  if (href && label) out.push({ type: 'link', label, href });
  else if (label) pushText(out, label);
  c.pos = bounds[1] + 1;
  return true;
}

export function parseInlines(text: string): InlineNode[] {
  const out: InlineNode[] = [];
  const c: Cursor = { text, pos: 0, nextSep: text.indexOf(']('), noCode: false, noStrong: false };
  let start = 0;
  while (c.pos < text.length) {
    const ch = text.charAt(c.pos);
    const ok =
      (ch === '`' && consumeDelim(c, out, start, '`')) ||
      (ch === '*' && consumeDelim(c, out, start, '**')) ||
      ((ch === '[' || ch === '!') && consumeLink(c, out, start));
    if (ok) start = c.pos;
    else c.pos += 1;
  }
  pushText(out, text.slice(start));
  return out;
}

function isMarkerLine(line: string, allowed: string): boolean {
  const m = line.charAt(0);
  if (line.length < 3 || !allowed.includes(m)) return false;
  let count = 0;
  for (const ch of line) {
    if (ch === m) count += 1;
    else if (ch !== ' ' && ch !== '\t') return false;
  }
  return count >= 3;
}

function parseAtxHeading(trimmed: string): string | null {
  let n = 0;
  while (n < 6 && trimmed.charAt(n) === '#') n += 1;
  const next = trimmed.charAt(n);
  return n > 0 && (next === ' ' || next === '\t') ? trimmed.slice(n + 1).trim() : null;
}

function stripQuoteLine(trimmed: string): string {
  let text = trimmed;
  while (text.startsWith('>')) text = text.slice(1).trim();
  if (!text.startsWith('[!')) return text;
  const close = text.indexOf(']');
  return close > 2 && close <= 16 && CALLOUTS.has(text.slice(2, close).toUpperCase())
    ? text.slice(close + 1).trim()
    : text;
}

function pushInlineBlock(s: State, type: 'heading' | 'paragraph' | 'quote', raw: string): void {
  const inlines = parseInlines(raw);
  if (inlines.length > 0) s.blocks.push({ type, inlines });
}

function flush(s: State, keep?: 'para' | 'list' | 'quote'): void {
  if (keep !== 'para' && s.para.length) pushInlineBlock(s, 'paragraph', s.para.splice(0).join(' '));
  if (keep !== 'list' && s.list.length) s.blocks.push({ type: 'list', items: s.list.splice(0) });
  if (keep !== 'quote' && s.quote.length) pushInlineBlock(s, 'quote', s.quote.splice(0).join(' '));
}

function consumeLine(s: State, line: string): void {
  if (!line) return flush(s);
  if (s.para.length === 1 && isMarkerLine(line, '-=')) {
    return pushInlineBlock(s, 'heading', s.para.pop() ?? '');
  }
  if (isMarkerLine(line, '-*_')) return flush(s);
  const heading = parseAtxHeading(line);
  if (heading !== null) {
    flush(s);
    return pushInlineBlock(s, 'heading', heading);
  }
  if (line.startsWith('- ') || line.startsWith('* ')) {
    flush(s, 'list');
    const inlines = parseInlines(line.slice(2).trim());
    if (inlines.length) s.list.push(inlines);
    return;
  }
  if (line.startsWith('>')) {
    flush(s, 'quote');
    const q = stripQuoteLine(line);
    if (q) s.quote.push(q);
    return;
  }
  flush(s, 'para');
  s.para.push(line);
}

export function parseSafeMarkdown(input: string | null | undefined): BlockNode[] {
  if (!input) return [];
  const bounded = input.length > MAX_MARKDOWN_INPUT ? input.slice(0, MAX_MARKDOWN_INPUT) : input;
  const state: State = { blocks: [], para: [], list: [], quote: [] };
  for (const rawLine of bounded.replace(/\r\n?/g, '\n').split('\n')) consumeLine(state, rawLine.trim());
  flush(state);
  return state.blocks;
}
