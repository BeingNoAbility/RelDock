import type { HtmlTagToken } from './web-audit-types.js';

const RAW_TEXT_TAGS = new Set(['script', 'style']);

function findTagEnd(html: string, start: number): number {
  let quote: string | null = null;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i] ?? '';
    if (quote) {
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function skipWhitespace(text: string, pos: number): number {
  let i = pos;
  while (i < text.length && /\s/.test(text[i] ?? '')) {
    i += 1;
  }
  return i;
}

function readAttrValue(raw: string, start: number): { value: string; nextIdx: number } {
  const ch = raw[start];
  if (ch === '"' || ch === "'") {
    const endQuote = raw.indexOf(ch, start + 1);
    const valEnd = endQuote === -1 ? raw.length : endQuote;
    return { value: raw.slice(start + 1, valEnd), nextIdx: endQuote === -1 ? raw.length : endQuote + 1 };
  }
  let i = start;
  while (i < raw.length && !/[\s>]/.test(raw[i] ?? '')) {
    i += 1;
  }
  return { value: raw.slice(start, i), nextIdx: i };
}

function parseAttributes(raw: string): Map<string, string> {
  const attrs = new Map<string, string>();
  let i = 0;
  while (i < raw.length) {
    i = skipWhitespace(raw, i);
    if (i >= raw.length || raw[i] === '/') {
      break;
    }
    const nameStart = i;
    while (i < raw.length && !/[\s=/>]/.test(raw[i] ?? '')) {
      i += 1;
    }
    const name = raw.slice(nameStart, i).toLowerCase();
    if (!name) {
      i += 1;
      continue;
    }
    i = skipWhitespace(raw, i);
    if (raw[i] !== '=') {
      attrs.set(name, '');
      continue;
    }
    const parsed = readAttrValue(raw, skipWhitespace(raw, i + 1));
    attrs.set(name, parsed.value);
    i = parsed.nextIdx;
  }
  return attrs;
}

function consumeRawBody(html: string, tagName: string, bodyStart: number): { body: string; nextIdx: number } {
  const closePattern = new RegExp(`</${tagName}\\s*>`, 'ig');
  closePattern.lastIndex = bodyStart;
  const match = closePattern.exec(html);
  if (!match) {
    return { body: html.slice(bodyStart), nextIdx: html.length };
  }
  return {
    body: html.slice(bodyStart, match.index),
    nextIdx: match.index + match[0].length,
  };
}

function parseTagInside(
  html: string,
  inside: string,
  afterGt: number,
): { token: HtmlTagToken | null; nextIdx: number } {
  if (inside.startsWith('/')) {
    const closeName = inside.slice(1).trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    return {
      token: closeName ? { kind: 'close', name: closeName, selfClosing: false, attrs: new Map() } : null,
      nextIdx: afterGt,
    };
  }
  const nameMatch = /^([a-zA-Z][a-zA-Z0-9:-]*)/.exec(inside);
  if (!nameMatch?.[1]) {
    return { token: null, nextIdx: afterGt };
  }
  const name = nameMatch[1].toLowerCase();
  const selfClosing = inside.endsWith('/');
  const attrs = parseAttributes(inside.slice(name.length, selfClosing ? -1 : inside.length));
  if (RAW_TEXT_TAGS.has(name) && !selfClosing) {
    const consumed = consumeRawBody(html, name, afterGt);
    return {
      token: { kind: 'open', name, selfClosing: false, attrs, body: consumed.body },
      nextIdx: consumed.nextIdx,
    };
  }
  return { token: { kind: 'open', name, selfClosing, attrs }, nextIdx: afterGt };
}

export function scanHtmlTags(html: string): HtmlTagToken[] {
  const tokens: HtmlTagToken[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      break;
    }
    if (html.startsWith('<!--', lt)) {
      const endComment = html.indexOf('-->', lt + 4);
      i = endComment === -1 ? html.length : endComment + 3;
      continue;
    }
    if (html[lt + 1] === '!') {
      const endDecl = html.indexOf('>', lt + 2);
      i = endDecl === -1 ? html.length : endDecl + 1;
      continue;
    }
    const gt = findTagEnd(html, lt + 1);
    if (gt === -1) {
      break;
    }
    const inside = html.slice(lt + 1, gt).trim();
    const parsed = inside ? parseTagInside(html, inside, gt + 1) : { token: null, nextIdx: gt + 1 };
    if (parsed.token) {
      tokens.push(parsed.token);
    }
    i = parsed.nextIdx;
  }
  return tokens;
}

export function extractMetaContent(
  tokens: readonly HtmlTagToken[],
  keyAttr: 'name' | 'http-equiv',
  expectedKey: string,
): string | null {
  const target = expectedKey.toLowerCase();
  for (const token of tokens) {
    if (token.kind === 'open' && token.name === 'meta' && token.attrs.get(keyAttr)?.toLowerCase() === target) {
      return token.attrs.get('content') ?? '';
    }
  }
  return null;
}

export function parseCspDirectives(csp: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of csp.split(';')) {
    const pieces = part.trim().split(/\s+/).filter(Boolean);
    const name = pieces[0]?.toLowerCase();
    if (name) {
      directives.set(name, pieces.slice(1));
    }
  }
  return directives;
}
