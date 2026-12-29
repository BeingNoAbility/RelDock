import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SafeMarkdown } from '../src/islands/SafeMarkdown';
import { MAX_MARKDOWN_INPUT, parseInlines, parseSafeMarkdown } from '../src/lib/safe-markdown';

class MockNode {
  parentNode: MockElement | null = null;
  readonly childNodes: MockNode[] = [];

  get firstChild(): MockNode | null {
    return this.childNodes[0] ?? null;
  }

  get nextSibling(): MockNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get textContent(): string {
    return this.childNodes.map((child) => child.textContent).join('');
  }
}

class MockText extends MockNode {
  readonly nodeType = 3;
  data: string;

  constructor(text: string) {
    super();
    this.data = String(text);
  }

  override get textContent(): string {
    return this.data;
  }
}

class MockElement extends MockNode {
  readonly nodeType = 1;
  readonly tagName: string;
  readonly localName: string;
  readonly nodeName: string;
  readonly style: Record<string, string> = {};
  readonly attributes = new Map<string, string>();

  constructor(tag: string) {
    super();
    this.localName = tag.toLowerCase();
    this.tagName = tag.toUpperCase();
    this.nodeName = this.tagName;
  }

  get className(): string {
    return this.attributes.get('class') ?? '';
  }

  set className(value: string) {
    this.attributes.set('class', value);
  }

  insertBefore<T extends MockNode>(child: T, before: MockNode | null): T {
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = before ? this.childNodes.indexOf(before) : -1;
    if (idx >= 0) this.childNodes.splice(idx, 0, child);
    else this.childNodes.push(child);
    child.parentNode = this;
    return child;
  }

  appendChild<T extends MockNode>(child: T): T {
    return this.insertBefore(child, null);
  }

  removeChild<T extends MockNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  findAll(predicate: (el: MockElement) => boolean): MockElement[] {
    const matches: MockElement[] = [];
    for (const child of this.childNodes) {
      if (child instanceof MockElement) {
        if (predicate(child)) matches.push(child);
        matches.push(...child.findAll(predicate));
      }
    }
    return matches;
  }
}

function setupMockDocument(): MockElement {
  const root = new MockElement('div');
  vi.stubGlobal('document', {
    createElement: (tag: string) => new MockElement(tag),
    createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    createTextNode: (text: string) => new MockText(text),
  });
  return root;
}

describe('parseSafeMarkdown AST', () => {
  it('parses ATX headings, Setext headings, dividers, lists, quotes, callouts, and paragraphs', () => {
    const md = [
      '# Main Heading',
      '###### Small Heading',
      '',
      'Setext Dashed Title',
      '-------------------',
      '',
      'Setext Equal Title',
      '==================',
      '',
      '> [!WARNING]',
      '> Only download from `GitHub` releases.',
      '',
      '> [!NOTE] Keep backups before upgrading.',
      '',
      '---',
      '',
      '- First **bold** item',
      '  * Indented item flattened to single list with [docs](https://example.com/docs)',
      '',
      '***',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      '| Val 1 | Val 2 |',
    ].join('\n');

    const blocks = parseSafeMarkdown(md);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'heading',
      'heading',
      'heading',
      'quote',
      'quote',
      'list',
      'paragraph',
    ]);

    expect(blocks[0]).toEqual({ type: 'heading', inlines: [{ type: 'text', text: 'Main Heading' }] });
    expect(blocks[2]).toEqual({
      type: 'heading',
      inlines: [{ type: 'text', text: 'Setext Dashed Title' }],
    });
    expect(blocks[3]).toEqual({
      type: 'heading',
      inlines: [{ type: 'text', text: 'Setext Equal Title' }],
    });
    expect(blocks[4]).toEqual({
      type: 'quote',
      inlines: [
        { type: 'text', text: 'Only download from ' },
        { type: 'code', text: 'GitHub' },
        { type: 'text', text: ' releases.' },
      ],
    });
    expect(blocks[5]).toEqual({
      type: 'quote',
      inlines: [{ type: 'text', text: 'Keep backups before upgrading.' }],
    });
    expect(blocks[6]).toEqual({
      type: 'list',
      items: [
        [
          { type: 'text', text: 'First ' },
          { type: 'strong', text: 'bold' },
          { type: 'text', text: ' item' },
        ],
        [
          { type: 'text', text: 'Indented item flattened to single list with ' },
          { type: 'link', label: 'docs', href: 'https://example.com/docs' },
        ],
      ],
    });
    // Tables fall back cleanly to a readable paragraph.
    expect(blocks[7]?.type).toBe('paragraph');
  });

  it('allows only safe https links and blocks javascript:, data:, http:, and credentialed URLs', () => {
    const line = [
      '[Safe](https://github.com/org/repo)',
      '[JS](javascript:alert(1))',
      '[JSUpper](JAVASCRIPT:alert(1))',
      '[Data](data:text/html,<script>alert(1)</script>)',
      '[Http](http://insecure.example.com)',
      '[Creds](https://user:pass@example.com/secret)',
    ].join(' ');

    const inlines = parseInlines(line);
    const links = inlines.filter((n) => n.type === 'link');
    expect(links).toEqual([{ type: 'link', label: 'Safe', href: 'https://github.com/org/repo' }]);
    const plainText = inlines
      .filter((n) => n.type === 'text')
      .map((n) => n.text)
      .join('');
    expect(plainText).toContain('JS');
    expect(plainText).toContain('Data');
    expect(plainText).toContain('Http');
    expect(plainText).toContain('Creds');
    expect(plainText).not.toContain('javascript:');
  });

  it('drops markdown images and badges completely without emitting alt text, and keeps raw HTML as plain text', () => {
    expect(parseSafeMarkdown('![image](https://example.com/a.png)')).toEqual([]);
    expect(
      parseSafeMarkdown(
        '![a](https://example.com/a.png)   ![b](https://example.com/b.png)\n\n[![Badge](https://img.shields.io/badge/a-b-blue)](https://example.com)',
      ),
    ).toEqual([]);
    expect(
      parseSafeMarkdown(
        [
          '# ![Heading Image](https://example.com/h.png)',
          '- ![List Image](https://example.com/l.png)',
          '> ![Quote Image](https://example.com/q.png)',
          '![Setext Image](https://example.com/s.png)',
          '---',
        ].join('\n'),
      ),
    ).toEqual([]);

    const md = [
      '![Banner Alt](https://example.com/banner.png)',
      '![](https://example.com/empty-alt.png)',
      '<img src=x onerror=alert(1)>',
      '<script>alert("xss")</script>',
    ].join('\n\n');

    const blocks = parseSafeMarkdown(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({
      type: 'paragraph',
      inlines: [{ type: 'text', text: '<img src=x onerror=alert(1)>' }],
    });
    expect(blocks[1]).toEqual({
      type: 'paragraph',
      inlines: [{ type: 'text', text: '<script>alert("xss")</script>' }],
    });
  });

  it('enforces MAX_MARKDOWN_INPUT=6000 truncation and linear <20ms runtime on adversarial inputs', () => {
    expect(MAX_MARKDOWN_INPUT).toBe(6000);

    const oversized = `${'a'.repeat(5995)}1234567890`;
    const parsedOversized = parseSafeMarkdown(oversized);
    expect(parsedOversized).toHaveLength(1);
    const renderedLen =
      parsedOversized[0]?.type === 'paragraph'
        ? parsedOversized[0].inlines
            .map((n) => (n.type === 'link' ? n.label : n.type === 'em' ? n.value : n.text))
            .join('').length
        : 0;
    expect(renderedLen).toBe(MAX_MARKDOWN_INPUT);

    const adversarialInputs = [
      '['.repeat(6000),
      '**'.repeat(3000),
      `${'['.repeat(5980)}](https://example.com)`,
      '`'.repeat(6000),
      '![alt]('.repeat(1000),
      '[![alt](https://a.png)]('.repeat(500),
      '_a '.repeat(2000),
      '*a '.repeat(2000),
      `https://user:pass@${'https://'.repeat(750)}`,
    ];

    for (const payload of adversarialInputs) {
      const start = performance.now();
      const blocks = parseSafeMarkdown(payload);
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(20);
      expect(Array.isArray(blocks)).toBe(true);
    }
  });

  it('linkifies bare https URLs with GitHub anti-phishing shortening and rejects bare http URLs', () => {
    const line = [
      'PR https://github.com/deskflow/deskflow/pull/9498,',
      'issue (https://github.com/deskflow/deskflow/issues/123/),',
      'diff https://github.com/deskflow/deskflow/compare/v1.20.0...v1.21.0.',
      'Site https://github.com/Genymobile/scrcpy.',
      'Phish https://evil.example/a/b/pull/9498',
      'SubPhish https://github.com.evil.example/a/b/pull/9498',
      'PortPhish https://github.com:8443/a/b/pull/9498',
      'Plain http://github.com/deskflow/deskflow/pull/9498',
      'Creds https://github.com@evil.example/a/b/pull/9498',
    ].join(' ');

    const inlines = parseInlines(line);
    const links = inlines.filter((n) => n.type === 'link');
    expect(links).toEqual([
      {
        type: 'link',
        label: '#9498',
        href: 'https://github.com/deskflow/deskflow/pull/9498',
      },
      {
        type: 'link',
        label: '#123',
        href: 'https://github.com/deskflow/deskflow/issues/123/',
      },
      {
        type: 'link',
        label: 'v1.20.0...v1.21.0',
        href: 'https://github.com/deskflow/deskflow/compare/v1.20.0...v1.21.0',
      },
      {
        type: 'link',
        label: 'https://github.com/Genymobile/scrcpy',
        href: 'https://github.com/Genymobile/scrcpy',
      },
      {
        type: 'link',
        label: 'https://evil.example/a/b/pull/9498',
        href: 'https://evil.example/a/b/pull/9498',
      },
      {
        type: 'link',
        label: 'https://github.com.evil.example/a/b/pull/9498',
        href: 'https://github.com.evil.example/a/b/pull/9498',
      },
      {
        type: 'link',
        label: 'https://github.com:8443/a/b/pull/9498',
        href: 'https://github.com:8443/a/b/pull/9498',
      },
    ]);
    // Phishing domains must never display as #9498.
    expect(links.filter((l) => l.label === '#9498')).toHaveLength(1);
    // Trailing punctuation stays as plain text, and bare http:// + credentialed URLs stay unlinked.
    const plain = inlines
      .filter((n) => n.type === 'text')
      .map((n) => n.text)
      .join('');
    expect(plain).toContain('http://github.com/deskflow/deskflow/pull/9498');
    expect(plain).toContain('https://github.com@evil.example/a/b/pull/9498');
    expect(plain).toContain('),');
  });

  it('parses word-boundary _italic_ and *italic* without corrupting snake_case identifiers', () => {
    expect(parseInlines('_hello world_ and *star italic*!')).toEqual([
      { type: 'em', value: 'hello world' },
      { type: 'text', text: ' and ' },
      { type: 'em', value: 'star italic' },
      { type: 'text', text: '!' },
    ]);

    const snakeLine = 'Keep SO_REUSEPORT, gamepad_driver, a_b_c, __init__, 2*3*4, and a * b * c intact.';
    expect(parseInlines(snakeLine)).toEqual([{ type: 'text', text: snakeLine }]);

    expect(parseInlines('Use SO_REUSEPORT with _careful_ tuning and **bold** text.')).toEqual([
      { type: 'text', text: 'Use SO_REUSEPORT with ' },
      { type: 'em', value: 'careful' },
      { type: 'text', text: ' tuning and ' },
      { type: 'strong', text: 'bold' },
      { type: 'text', text: ' text.' },
    ]);
  });
});

describe('SafeMarkdown Preact rendering', () => {
  let mountedRoot: MockElement | null = null;

  afterEach(() => {
    if (mountedRoot) {
      act(() => {
        render(null, mountedRoot as unknown as Element);
      });
      mountedRoot = null;
    }
    vi.unstubAllGlobals();
  });

  it('renders restrained headings, lists, quotes, inline code/strong/https links with zero XSS or img injection', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    const md = [
      '# Huge Title Attempt',
      '',
      '> [!IMPORTANT]',
      '> Verify `SHA-256` before installing.',
      '',
      '- **Feature** with [Release Notes](https://github.com/org/repo/releases) and _subtle note_ for https://github.com/deskflow/deskflow/pull/9498',
      '- Blocked [Bad Link](javascript:alert(1)) and ![Photo](https://example.com/a.png)',
      '',
      'Raw <img src=x onerror=alert(1)> payload.',
    ].join('\n');

    act(() => {
      render(h(SafeMarkdown, { text: md }), root as unknown as Element);
    });

    // Headings stay restrained as h4 with text-xs font-semibold (never h1/h2/h3).
    expect(root.findAll((el) => el.localName === 'h1')).toHaveLength(0);
    expect(root.findAll((el) => el.localName === 'h2')).toHaveLength(0);
    const h4s = root.findAll((el) => el.localName === 'h4');
    expect(h4s).toHaveLength(1);
    expect(h4s[0]?.textContent).toBe('Huge Title Attempt');
    expect(h4s[0]?.className).toContain('text-xs');
    expect(h4s[0]?.className).toContain('font-semibold');

    // Quote with callout stripped and inline code chip.
    const quotes = root.findAll((el) => el.localName === 'blockquote');
    expect(quotes).toHaveLength(1);
    expect(quotes[0]?.textContent).toBe('Verify SHA-256 before installing.');
    expect(quotes[0]?.textContent).not.toContain('[!IMPORTANT]');
    const codes = root.findAll((el) => el.localName === 'code');
    expect(codes).toHaveLength(1);
    expect(codes[0]?.className).toContain('rd-mono');
    expect(codes[0]?.textContent).toBe('SHA-256');

    // List with strong, em & only the safe https links.
    const lists = root.findAll((el) => el.localName === 'ul');
    expect(lists).toHaveLength(1);
    expect(lists[0]?.className).toContain('list-disc');
    expect(root.findAll((el) => el.localName === 'li')).toHaveLength(2);
    expect(root.findAll((el) => el.localName === 'strong')[0]?.textContent).toBe('Feature');
    const ems = root.findAll((el) => el.localName === 'em');
    expect(ems).toHaveLength(1);
    expect(ems[0]?.className).toContain('italic');
    expect(ems[0]?.textContent).toBe('subtle note');

    const links = root.findAll((el) => el.localName === 'a');
    expect(links).toHaveLength(2);
    expect(links[0]?.getAttribute('href')).toBe('https://github.com/org/repo/releases');
    expect(links[0]?.getAttribute('target')).toBe('_blank');
    expect(links[0]?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[1]?.getAttribute('href')).toBe('https://github.com/deskflow/deskflow/pull/9498');
    expect(links[1]?.textContent).toBe('#9498');
    expect(links[1]?.getAttribute('rel')).toBe('noopener noreferrer');

    // Strict zero XSS / zero image / zero inline style guarantees.
    expect(root.findAll((el) => el.localName === 'img')).toHaveLength(0);
    expect(root.findAll((el) => el.localName === 'script')).toHaveLength(0);
    expect(root.findAll((el) => el.localName === 'hr')).toHaveLength(0);
    expect(root.findAll((el) => el.getAttribute('style') !== null)).toHaveLength(0);
    expect(root.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(root.textContent).not.toContain('Photo');
  });

  it('renders nothing for empty or null input', () => {
    const root = setupMockDocument();
    mountedRoot = root;
    act(() => {
      render(h(SafeMarkdown, { text: null }), root as unknown as Element);
    });
    expect(root.childNodes).toHaveLength(0);
  });
});
