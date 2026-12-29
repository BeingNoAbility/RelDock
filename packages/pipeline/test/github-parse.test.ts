import { describe, expect, it } from 'vitest';
import { sanitizeReleaseSummary } from '../src/github-parse.js';

describe('sanitizeReleaseSummary', () => {
  it('strips HTML tags, normalizes CRLF, collapses excessive blank lines, and trims', () => {
    const raw =
      '  <p>Hello <b>World</b></p>\r\n\r\n\r\n\r\n<img src="x" onerror="alert(1)">\r\n\r\n- Item 1  \r\n';
    const result = sanitizeReleaseSummary(raw);
    expect(result).not.toContain('<p>');
    expect(result).not.toContain('<b>');
    expect(result).not.toContain('<img');
    expect(result).not.toContain('\r');
    expect(result).not.toContain('\n\n\n');
    expect(result).toBe('Hello  World\n\n- Item 1');
  });

  it('returns empty string for null, undefined, whitespace, or non-positive maxChars', () => {
    expect(sanitizeReleaseSummary(null)).toBe('');
    expect(sanitizeReleaseSummary(undefined)).toBe('');
    expect(sanitizeReleaseSummary('   \r\n  ')).toBe('');
    expect(sanitizeReleaseSummary('hello', 0)).toBe('');
  });

  it('accumulates complete lines within maxChars without breaking markdown links across lines', () => {
    const line1 = '## Highlights';
    const line2 = '- Added [fast search](https://example.com/search) support.';
    const line3 = '- Fixed [very long link label](https://example.com/very/long/path/to/release/notes).';
    const body = `${line1}\n${line2}\n${line3}`;

    // Fits line1 + line2, but line3 overflows budget.
    const result = sanitizeReleaseSummary(body, line1.length + 1 + line2.length + 10);
    expect(result).toBe(`${line1}\n${line2}`);
    expect(result).not.toContain('https://example.com/very');
  });

  it('falls back to word-boundary truncation with ellipsis when first line exceeds maxChars', () => {
    const longFirstLine =
      'This is a single very long release summary line with multiple words that exceeds the budget easily.';
    const result = sanitizeReleaseSummary(longFirstLine, 45);
    expect(result.length).toBeLessThanOrEqual(45);
    expect(result.endsWith('...')).toBe(true);
    expect(result).toBe('This is a single very long release...');
  });

  it('prevents mid-link truncation when first line exceeds maxChars', () => {
    const lineWithLink =
      'Watch overview: [WeChat Channels](https://weixin.qq.com/sph/AxJwJ2VXO) and [YouTube](https://youtu.be/1S_2qg3QMEc)';
    // Cut right inside [WeChat Channels](https://...)
    const cutInsideLabel = sanitizeReleaseSummary(lineWithLink, 28);
    expect(cutInsideLabel.length).toBeLessThanOrEqual(28);
    expect(cutInsideLabel).toBe('Watch overview...');
    expect(cutInsideLabel).not.toContain('[');

    const cutInsideUrl = sanitizeReleaseSummary(lineWithLink, 48);
    expect(cutInsideUrl.length).toBeLessThanOrEqual(48);
    expect(cutInsideUrl).toBe('Watch overview...');
    expect(cutInsideUrl).not.toContain('](');

    // First token itself is an oversized link starting at index 0.
    const linkOnly = '[SuperLongLinkTitle](https://example.com/a/b/c/d/e/f/g/h/i/j/k)';
    const cutLinkOnly = sanitizeReleaseSummary(linkOnly, 30);
    expect(cutLinkOnly.length).toBeLessThanOrEqual(30);
    expect(cutLinkOnly).toBe('SuperLongLinkTitle...');
    expect(cutLinkOnly).not.toContain('](');
  });

  it('removes dangling trailing ATX and Setext headings when truncation occurs', () => {
    const atxBody = [
      '## Highlights',
      '- Shipped dark mode.',
      '',
      '### Next Section',
      '- '.padEnd(100, 'x'),
    ].join('\n');
    const atxResult = sanitizeReleaseSummary(atxBody, 65);
    expect(atxResult).toBe('## Highlights\n- Shipped dark mode.');

    const setextBody = [
      'Summary paragraph.',
      '',
      'Upcoming Fixes',
      '--------------',
      '- '.padEnd(100, 'y'),
    ].join('\n');
    const setextResult = sanitizeReleaseSummary(setextBody, 65);
    expect(setextResult).toBe('Summary paragraph.');
  });

  it('preserves trailing headings when no truncation occurs', () => {
    const shortBody = 'Intro line\n\n## Final Heading';
    expect(sanitizeReleaseSummary(shortBody, 700)).toBe(shortBody);
  });

  it('cleans incomplete table tails and dangling table headers when truncated', () => {
    const brokenRowBody = [
      'Release overview.',
      '| OS | File |',
      '| --- | --- |',
      '| Windows | installer.exe',
      '| macOS | '.padEnd(120, 'z'),
    ].join('\n');
    const result = sanitizeReleaseSummary(brokenRowBody, 90);
    expect(result).toBe('Release overview.');

    const headerDividerOnly = [
      'Release overview.',
      '',
      '## Downloads',
      '| Arch | Link |',
      '| --- | --- |',
      `| x64 | [EXE](https://example.com/${'a'.repeat(120)}) |`,
    ].join('\n');
    const result2 = sanitizeReleaseSummary(headerDividerOnly, 95);
    expect(result2).toBe('Release overview.');
  });

  it('removes unclosed fenced code blocks when truncated', () => {
    const body = [
      'Checksums below.',
      '',
      '```',
      '$ sha256sum app.tar.xz',
      'a'.repeat(120),
      '```',
    ].join('\n');
    const result = sanitizeReleaseSummary(body, 60);
    expect(result).toBe('Checksums below.');
    expect(result).not.toContain('```');
  });
});
