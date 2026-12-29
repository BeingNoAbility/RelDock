import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { encode } from 'uqr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StackQrPanel } from '../src/islands/StackQrPanel';
import { buildLocalQrSvg, MAX_QR_URL_LENGTH } from '../src/lib/qr-svg';

const FINDER_7X7 = [
  '1111111',
  '1000001',
  '1011101',
  '1011101',
  '1011101',
  '1000001',
  '1111111',
];

const SVG_RUN_COMMAND_PATTERN = /^M(\d+) (\d+)h(\d+)v1h-(\d+)z$/;
const SVG_PATH_VALIDATOR = /^(?:M\d+ \d+h\d+v1h-\d+z)+$/;

function rasterizePath(size: number, path: string): boolean[][] {
  const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  const commands = path.match(/M\d+ \d+h\d+v1h-\d+z/g) ?? [];
  for (const cmd of commands) {
    const match = SVG_RUN_COMMAND_PATTERN.exec(cmd);
    if (!match) {
      throw new Error(`Unexpected SVG path segment: ${cmd}`);
    }
    const x = Number(match[1]);
    const y = Number(match[2]);
    const run = Number(match[3]);
    const back = Number(match[4]);
    expect(back).toBe(run);
    for (let dx = 0; dx < run; dx += 1) {
      expect(grid[y]?.[x + dx]).toBe(false);
      grid[y][x + dx] = true;
    }
  }
  return grid;
}

function extractRegion(grid: boolean[][], startX: number, startY: number, span: number): string[] {
  const rows: string[] = [];
  for (let y = 0; y < span; y += 1) {
    let line = '';
    for (let x = 0; x < span; x += 1) {
      line += grid[startY + y]?.[startX + x] ? '1' : '0';
    }
    rows.push(line);
  }
  return rows;
}

describe('buildLocalQrSvg', () => {
  it('rejects empty and whitespace-only inputs', () => {
    expect(MAX_QR_URL_LENGTH).toBe(1000);
    expect(buildLocalQrSvg('')).toEqual({ ok: false, reason: 'empty' });
    expect(buildLocalQrSvg('   \t\n  ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('generates valid run-length merged SVG path matching uqr matrix with finder corners and 2-module quiet zone', () => {
    const shortUrl =
      'https://reldock.local/zh/stack/#stack=eyJ2IjoxLCJpZHMiOlsibG9jYWxzZW5kIiwiaWluYSJdfQ';
    const result = buildLocalQrSvg(shortUrl);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(SVG_PATH_VALIDATOR.test(result.path)).toBe(true);

    const expected = encode(shortUrl, { ecc: 'M', border: 2 });
    expect(result.size).toBe(expected.size);

    const grid = rasterizePath(result.size, result.path);
    expect(grid).toEqual(expected.data);

    // Verify 2-module white border on all 4 edges.
    for (let i = 0; i < result.size; i += 1) {
      expect(grid[0][i]).toBe(false);
      expect(grid[1][i]).toBe(false);
      expect(grid[result.size - 1][i]).toBe(false);
      expect(grid[result.size - 2][i]).toBe(false);
      expect(grid[i][0]).toBe(false);
      expect(grid[i][1]).toBe(false);
      expect(grid[i][result.size - 1]).toBe(false);
      expect(grid[i][result.size - 2]).toBe(false);
    }

    // Verify top-left, top-right, and bottom-left 7x7 QR finder patterns (offset by border = 2).
    const farCorner = result.size - 2 - 7;
    expect(extractRegion(grid, 2, 2, 7)).toEqual(FINDER_7X7);
    expect(extractRegion(grid, farCorner, 2, 7)).toEqual(FINDER_7X7);
    expect(extractRegion(grid, 2, farCorner, 7)).toEqual(FINDER_7X7);
    // Run-length merging combines the top 7-module finder bar into a single segment.
    expect(result.path).toContain('M2 2h7v1h-7z');
  });

  it('uses ECC M up to 500 bytes and degrades to ECC L for 501..1000 bytes', () => {
    const prefix = 'https://reldock.local/zh/stack/#stack=';
    const url500 = `${prefix}${'a'.repeat(500 - prefix.length)}`;
    const url501 = `${prefix}${'a'.repeat(501 - prefix.length)}`;
    const url600 = `${prefix}${'a'.repeat(600 - prefix.length)}`;
    const url1000 = `${prefix}${'a'.repeat(1000 - prefix.length)}`;

    const res500 = buildLocalQrSvg(url500);
    const res501 = buildLocalQrSvg(url501);
    const res600 = buildLocalQrSvg(url600);
    const res1000 = buildLocalQrSvg(url1000);

    expect(res500.ok).toBe(true);
    expect(res501.ok).toBe(true);
    expect(res600.ok).toBe(true);
    expect(res1000.ok).toBe(true);
    if (!res500.ok || !res501.ok || !res600.ok || !res1000.ok) return;

    const enc500M = encode(url500, { ecc: 'M', border: 2 });
    const enc501L = encode(url501, { ecc: 'L', border: 2 });
    const enc600L = encode(url600, { ecc: 'L', border: 2 });
    const enc600M = encode(url600, { ecc: 'M', border: 2 });
    const enc1000L = encode(url1000, { ecc: 'L', border: 2 });

    expect(res500.size).toBe(enc500M.size);
    expect(res501.size).toBe(enc501L.size);
    expect(res600.size).toBe(enc600L.size);
    expect(res600.size).toBeLessThan(enc600M.size);
    expect(res1000.size).toBe(enc1000L.size);
    expect(SVG_PATH_VALIDATOR.test(res1000.path)).toBe(true);
  });

  it('rejects ASCII and multi-byte UTF-8 payloads exceeding 1000 bytes', () => {
    const overAscii = `https://reldock.local/zh/stack/#stack=${'b'.repeat(963)}`;
    expect(new TextEncoder().encode(overAscii).length).toBe(1001);
    expect(buildLocalQrSvg(overAscii)).toEqual({ ok: false, reason: 'too-long' });

    // 334 CJK characters = 1002 UTF-8 bytes even though string.length === 334
    const overUtf8 = '软'.repeat(334);
    expect(overUtf8.length).toBe(334);
    expect(new TextEncoder().encode(overUtf8).length).toBe(1002);
    expect(buildLocalQrSvg(overUtf8)).toEqual({ ok: false, reason: 'too-long' });
  });
});

class SimpleNode {
  parentNode: SimpleElement | null = null;
  readonly childNodes: SimpleNode[] = [];
  get firstChild(): SimpleNode | null { return this.childNodes[0] ?? null; }
  get nextSibling(): SimpleNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }
  get textContent(): string { return this.childNodes.map((c) => c.textContent).join(''); }
}

class SimpleText extends SimpleNode {
  readonly nodeType = 3;
  data: string;
  constructor(text: string) { super(); this.data = String(text); }
  override get textContent(): string { return this.data; }
}

class SimpleElement extends SimpleNode {
  readonly nodeType = 1;
  readonly localName: string;
  readonly tagName: string;
  readonly nodeName: string;
  readonly attributes = new Map<string, string>();
  readonly style: Record<string, string> = {};
  private readonly target = new EventTarget();
  constructor(tag: string) {
    super();
    this.localName = tag.toLowerCase();
    this.tagName = tag.toUpperCase();
    this.nodeName = this.tagName;
  }
  get className(): string { return this.attributes.get('class') ?? ''; }
  set className(v: string) { this.attributes.set('class', v); }
  insertBefore<T extends SimpleNode>(child: T, before: SimpleNode | null): T {
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = before ? this.childNodes.indexOf(before) : -1;
    if (idx >= 0) this.childNodes.splice(idx, 0, child);
    else this.childNodes.push(child);
    child.parentNode = this;
    return child;
  }
  appendChild<T extends SimpleNode>(child: T): T { return this.insertBefore(child, null); }
  removeChild<T extends SimpleNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) { this.childNodes.splice(idx, 1); child.parentNode = null; }
    return child;
  }
  setAttribute(k: string, v: string): void { this.attributes.set(k, String(v)); }
  removeAttribute(k: string): void { this.attributes.delete(k); }
  getAttribute(k: string): string | null { return this.attributes.get(k) ?? null; }
  addEventListener(type: string, fn: EventListenerOrEventListenerObject): void { this.target.addEventListener(type, fn); }
  removeEventListener(type: string, fn: EventListenerOrEventListenerObject): void { this.target.removeEventListener(type, fn); }
  findAll(pred: (el: SimpleElement) => boolean): SimpleElement[] {
    const out: SimpleElement[] = [];
    for (const c of this.childNodes) {
      if (c instanceof SimpleElement) {
        if (pred(c)) out.push(c);
        out.push(...c.findAll(pred));
      }
    }
    return out;
  }
}

describe('StackQrPanel rendering', () => {
  let root: SimpleElement | null = null;

  afterEach(() => {
    if (root) {
      act(() => render(null, root as unknown as Element));
      root = null;
    }
    vi.unstubAllGlobals();
  });

  function mountQr(locale: 'zh' | 'en', shareUrl: string) {
    root = new SimpleElement('div');
    vi.stubGlobal('document', {
      createElement: (tag: string) => new SimpleElement(tag),
      createElementNS: (_ns: string, tag: string) => new SimpleElement(tag),
      createTextNode: (text: string) => new SimpleText(text),
    });
    act(() => {
      render(
        h(StackQrPanel, { locale, shareUrl, onClose: () => undefined }),
        root as unknown as Element,
      );
    });
    return root;
  }

  it('renders pure JSX SVG without inline styles and shows too-long fallback notice when over 1000 bytes', () => {
    const okRoot = mountQr(
      'zh',
      'https://reldock.local/zh/stack/#stack=eyJ2IjoxLCJpZHMiOlsibG9jYWxzZW5kIl19',
    );
    const svg = okRoot.findAll((el) => el.localName === 'svg')[0];
    expect(svg).toBeDefined();
    expect(svg?.getAttribute('shape-rendering')).toBe('crispEdges');
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('class')).toBe('rd-qr-svg');
    expect(svg?.getAttribute('viewBox')).toMatch(/^0 0 \d+ \d+$/);
    expect(okRoot.findAll((el) => el.localName === 'rect')).toHaveLength(1);
    expect(okRoot.findAll((el) => el.localName === 'path')).toHaveLength(1);
    expect(okRoot.findAll((el) => el.getAttribute('style') !== null)).toHaveLength(0);
    expect(okRoot.textContent).toContain('二维码纯本地生成');

    const longRoot = mountQr('en', `https://reldock.local/en/stack/#stack=${'x'.repeat(1000)}`);
    expect(longRoot.findAll((el) => el.localName === 'svg')).toHaveLength(0);
    expect(longRoot.textContent).toContain('Copy share link');
    expect(longRoot.textContent).toContain('Export JSON backup');
  });
});
