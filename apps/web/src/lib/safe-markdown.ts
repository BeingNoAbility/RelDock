import { parseInlines, type InlineNode } from './safe-markdown-inline';

export { parseInlines, type InlineNode };

export const MAX_MARKDOWN_INPUT = 6000;

export type BlockNode =
  | { type: 'heading' | 'quote' | 'paragraph'; inlines: InlineNode[] }
  | { type: 'list'; items: InlineNode[][] };

const CALLOUTS = new Set(['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']);

type State = { blocks: BlockNode[]; para: string[]; list: InlineNode[][]; quote: string[] };

function inlineContent(node: InlineNode): string {
  if (node.type === 'link') return node.label;
  if (node.type === 'em') return node.value;
  return node.text;
}

function parseVisibleInlines(raw: string): InlineNode[] {
  const nodes = parseInlines(raw);
  if (nodes[0]?.type === 'text') nodes[0].text = nodes[0].text.trimStart();
  const last = nodes[nodes.length - 1];
  if (last?.type === 'text') last.text = last.text.trimEnd();
  const out = nodes.filter((n) => n.type !== 'text' || n.text.length > 0);
  return out.some((n) => inlineContent(n).trim()) ? out : [];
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
  const tag = close > 2 && close <= 16 ? text.slice(2, close).toUpperCase() : '';
  return CALLOUTS.has(tag) ? text.slice(close + 1).trim() : text;
}

function pushInlineBlock(s: State, type: 'heading' | 'paragraph' | 'quote', raw: string): void {
  const inlines = parseVisibleInlines(raw);
  if (inlines.length > 0) s.blocks.push({ type, inlines });
}

function flush(s: State, keep?: 'para' | 'list' | 'quote'): void {
  if (keep !== 'para' && s.para.length) pushInlineBlock(s, 'paragraph', s.para.splice(0).join(' '));
  if (keep !== 'list' && s.list.length) s.blocks.push({ type: 'list', items: s.list.splice(0) });
  if (keep !== 'quote' && s.quote.length) pushInlineBlock(s, 'quote', s.quote.splice(0).join(' '));
}

function consumeLine(s: State, line: string): void {
  if (!line) return flush(s);
  if (s.para.length === 1 && isMarkerLine(line, '-=')) return pushInlineBlock(s, 'heading', s.para.pop() ?? '');
  if (isMarkerLine(line, '-*_')) return flush(s);
  const heading = parseAtxHeading(line);
  if (heading !== null) { flush(s); return pushInlineBlock(s, 'heading', heading); }
  if (line.startsWith('- ') || line.startsWith('* ')) {
    flush(s, 'list');
    const inlines = parseVisibleInlines(line.slice(2).trim());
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
