import { describe, expect, it } from 'vitest';
import { sanitizeReleaseSummary } from '../src/github-parse.js';
import { measureVisibleLength } from '../src/summary-filter.js';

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

  it('accumulates complete lines within visible budget without breaking markdown links across lines', () => {
    const line1 = '## Highlights';
    const line2 = '- Added [fast search](https://example.com/search) support.';
    const line3 = '- Fixed [very long link label](https://example.com/very/long/path/to/release/notes).';
    const body = `${line1}\n${line2}\n${line3}`;

    // Fits line1 + line2 visible chars (13 + 1 + 28 = 42), while line3 adds 30 visible chars -> 72 > 55.
    const result = sanitizeReleaseSummary(body, 55);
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

  it('prevents mid-link truncation when first line exceeds maxRawChars', () => {
    const lineWithLink =
      'Watch overview: [WeChat Channels](https://weixin.qq.com/sph/AxJwJ2VXO) and [YouTube](https://youtu.be/1S_2qg3QMEc)';
    // Cut right inside [WeChat Channels](https://...)
    const cutInsideLabel = sanitizeReleaseSummary(lineWithLink, 28, 28);
    expect(cutInsideLabel.length).toBeLessThanOrEqual(28);
    expect(cutInsideLabel).toBe('Watch overview...');
    expect(cutInsideLabel).not.toContain('[');

    const cutInsideUrl = sanitizeReleaseSummary(lineWithLink, 48, 48);
    expect(cutInsideUrl.length).toBeLessThanOrEqual(48);
    expect(cutInsideUrl).toBe('Watch overview...');
    expect(cutInsideUrl).not.toContain('](');

    // First token itself is an oversized link starting at index 0.
    const linkOnly = '[SuperLongLinkTitle](https://example.com/a/b/c/d/e/f/g/h/i/j/k)';
    const cutLinkOnly = sanitizeReleaseSummary(linkOnly, 30, 30);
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

  it('removes dangling trailing headings, rules, empty callouts, and unclosed fences even without truncation', () => {
    expect(sanitizeReleaseSummary('Intro line\n\n## Final Heading', 850)).toBe('Intro line');
    expect(sanitizeReleaseSummary('Intro line\n\n---', 850)).toBe('Intro line');
    expect(sanitizeReleaseSummary('Intro line\n\n## Before you upgrade\n\n> [!WARNING]', 850)).toBe(
      'Intro line',
    );
    expect(sanitizeReleaseSummary('Intro line\n\n```\nunclosed', 850)).toBe('Intro line');
  });

  it('filters rustdesk-style leading image, download table, and badge links to surface real changelog entries', () => {
    const rustdeskBody = [
      '![image](https://github.com/rustdesk/rustdesk/assets/71636191/83754a64-31b8-47f0-8570-da22207759a9)',
      '',
      '| Architecture | Windows | Ubuntu | Mac |',
      '|--------------|---------|--------|-----|',
      '| x86-64 (64-bit) | [EXE](https://example.com/x64.exe) | [DEB](https://example.com/x64.deb) | [DMG](https://example.com/x64.dmg) |',
      '| AArch64 (ARM64) | [EXE](https://example.com/arm64.exe) | [DEB](https://example.com/arm64.deb) | [DMG](https://example.com/arm64.dmg) |',
      '',
      '[![RustDesk Server Pro](https://img.shields.io/badge/Pro-blue)](https://rustdesk.com/pricing.html) [![Docs](https://img.shields.io/badge/Docs-green)](https://rustdesk.com/docs)',
      '',
      '## For more downloads: [check below please](#)',
      '',
      '# Changelog',
      '',
      '# Added',
      '',
      '- [feat: optionally close other connections #17447](https://github.com/rustdesk/rustdesk/pull/17447)',
      '',
      '# Fixes',
      '',
      '- [fix(clipboard): honor file-only mode on Windows #17463](https://github.com/rustdesk/rustdesk/pull/17463)',
    ].join('\n');

    const result = sanitizeReleaseSummary(rustdeskBody);
    expect(result).not.toContain('![image]');
    expect(result).not.toContain('img.shields.io');
    expect(result).not.toContain('| Architecture |');
    expect(result).toContain('# Changelog');
    expect(result).toContain('# Added');
    expect(result).toContain('#17447');
    expect(result).toContain('# Fixes');
    expect(result).toContain('#17463');
  });

  it('filters anything-llm-style leading banner and mid-body screenshot table while keeping full sections under 3000-char default', () => {
    const roleParagraph =
      'Multi-user mode is no longer limited to Admin, Manager and Default. Admins can now create their own roles from a set of permissions, such as access to every workspace, managing workspace members or documents, viewing all chats, managing embeds or viewing event logs, and assign them to users. A custom role can always chat in the workspaces its users are added to, and gets only the extra permissions you pick. Risky permissions are flagged in the editor, and users who can manage other users can only hand out roles that hold no more than their own. Find it under **Settings -> Admin -> Roles**. ([#7561](https://github.com/Mintplex-Labs/anything-llm/pull/7561))';
    const anythingLlmBody = [
      '![AnythingLLM v1.21.0](https://github.com/user-attachments/assets/f6225875-16c5-425e-a4b7-b378b8cdc46f)',
      '',
      '## Highlights',
      '',
      '### Custom roles and permissions',
      roleParagraph,
      '',
      '| Roles | Editing a role |',
      '|---|---|',
      '| ![Roles list](https://example.com/roles.png) | ![Edit modal](https://example.com/edit.png) |',
      '',
      '![Users with custom roles](https://example.com/users.png)',
      '',
      '### Scoped developer API keys',
      'API keys no longer have to be full access. '.repeat(12),
    ].join('\n');

    const result = sanitizeReleaseSummary(anythingLlmBody);
    expect(result).not.toContain('![');
    expect(result).not.toContain('| Roles |');
    expect(result).toContain('## Highlights');
    expect(result).toContain('### Custom roles and permissions');
    expect(result).toContain(roleParagraph);
    expect(result).toContain('### Scoped developer API keys');

    const tightResult = sanitizeReleaseSummary(anythingLlmBody, 850);
    expect(tightResult).toContain(roleParagraph);
    expect(tightResult).not.toContain('### Scoped developer API keys');
  });

  it('filters powertoys-style installer hash tables and strips orphaned Installer Hashes headings', () => {
    const tailTableOnly = [
      'This hotfix release resolves Mouse Without Borders crashes and disables PowerDisplay refresh-rate control by default.',
      '',
      '## Installer Hashes',
      '',
      '| Description | Filename | sha256 hash |',
      '| --- | --- | --- |',
      '| Per user - x64 | [PowerToysUserSetup-x64.exe](https://example.com/x64.exe) | `F401C5FB` |',
    ].join('\n');

    const resultTailOnly = sanitizeReleaseSummary(tailTableOnly);
    expect(resultTailOnly).toBe(
      'This hotfix release resolves Mouse Without Borders crashes and disables PowerDisplay refresh-rate control by default.',
    );

    const midBodyTable = [
      tailTableOnly,
      '',
      '## Highlights',
      '',
      '### Mouse Without Borders',
      '',
      '- Fixes unhandled `COMException` crashes in `InputInjector`.',
    ].join('\n');

    const resultMidBody = sanitizeReleaseSummary(midBodyTable);
    expect(resultMidBody).not.toContain('## Installer Hashes');
    expect(resultMidBody).not.toContain('| Description |');
    expect(resultMidBody).toContain('## Highlights');
    expect(resultMidBody).toContain('### Mouse Without Borders');
    expect(resultMidBody).toContain('COMException');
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

  it('measures visible length without penalizing markdown or GitHub PR/issue/compare URLs and keeps full RustDesk sections', () => {
    expect(
      measureVisibleLength(
        '- [feat: option #17447](https://github.com/rustdesk/rustdesk/pull/17447)',
      ),
    ).toBe('- feat: option #17447'.length);
    expect(
      measureVisibleLength('* Fix bug by @dev in https://github.com/deskflow/deskflow/pull/9498'),
    ).toBe('* Fix bug by @dev in #9498'.length);
    expect(
      measureVisibleLength('See https://github.com/deskflow/deskflow/issues/123.'),
    ).toBe('See #123.'.length);
    expect(
      measureVisibleLength('Diff: https://github.com/org/repo/compare/v1.0.0...v1.1.0'),
    ).toBe('Diff: v1.0.0...v1.1.0'.length);

    const rustdeskFull = [
      '## For more downloads ([Fedora](https://github.com/rustdesk/rustdesk/releases/download/1.5.5/rustdesk-1.5.5-0.x86_64.rpm) / [Arch Linux](https://github.com/rustdesk/rustdesk/releases/download/1.5.5/rustdesk-1.5.5-0-x86_64.pkg.tar.zst) / [Suse](https://github.com/rustdesk/rustdesk/releases/download/1.5.5/rustdesk-1.5.5-0.x86_64-suse.rpm) / [AppImage](https://github.com/rustdesk/rustdesk/releases/download/1.5.5/rustdesk-1.5.5-x86_64.AppImage)): [check below please](#)',
      '',
      '# Changelog',
      '<details><summary>Changelog</summary>',
      '',
      '# Added',
      '- [feat: optionally close other connections #17447](https://github.com/rustdesk/rustdesk/pull/17447)',
      '- [feat: custom cursor scaling #17450](https://github.com/rustdesk/rustdesk/pull/17450)',
      '',
      '# Changes',
      '- [chore: refine Wayland clipboard sync #17455](https://github.com/rustdesk/rustdesk/pull/17455)',
      '',
      '# Fixes',
      '- [fix(clipboard): honor file-only mode on Windows #17463](https://github.com/rustdesk/rustdesk/pull/17463)',
      '</details>',
    ].join('\n');

    const result = sanitizeReleaseSummary(rustdeskFull);
    expect(result).toContain('# Added');
    expect(result).toContain('# Changes');
    expect(result).toContain('# Fixes');
    expect(result).toContain('#17447');
    expect(result).toContain('#17455');
    expect(result).toContain('#17463');
    expect(result.match(/^Changelog$/gm)).toBeNull();
  });

  it('enforces maxRawChars=6000 hard cap even when visible length stays well below 3000', () => {
    const longUrl = `https://github.com/org/repo/releases/download/v1.0.0/${'x'.repeat(260)}.tar.gz`;
    const lines = Array.from({ length: 40 }, (_, i) => `- [Item ${i}](${longUrl})`);
    const result = sanitizeReleaseSummary(lines.join('\n'));
    expect(result.length).toBeLessThanOrEqual(6000);
    expect(result.length).toBeGreaterThan(5000);
    expect(result).toContain('- [Item 0]');
    expect(result).not.toContain('- [Item 39]');
  });

  it('strips placeholder <summary> tags, preserves semantic <summary> labels, and deduplicates heading echoes', () => {
    const placeholderBody = [
      '# Changelog',
      '<details>',
      '  <summary>  Changelog  </summary>',
      '- Shipped fast sync',
      '</details>',
      '<details><summary>Click to expand</summary>More details here</details>',
      '<details><summary>Details</summary>Extra line</details>',
    ].join('\n');
    const cleanedPlaceholder = sanitizeReleaseSummary(placeholderBody);
    expect(cleanedPlaceholder).toContain('# Changelog');
    expect(cleanedPlaceholder).toContain('- Shipped fast sync');
    expect(cleanedPlaceholder).toContain('More details here');
    expect(cleanedPlaceholder).toContain('Extra line');
    expect(cleanedPlaceholder).not.toContain('Click to expand');
    expect(cleanedPlaceholder).not.toContain('Details');
    expect(cleanedPlaceholder.match(/^\s*Changelog\s*$/gm)).toBeNull();

    const semanticBody = [
      '## Release Notes',
      '<details><summary>Breaking Changes</summary>',
      '- Dropped legacy v1 API',
      '</details>',
    ].join('\n');
    const cleanedSemantic = sanitizeReleaseSummary(semanticBody);
    expect(cleanedSemantic).toContain('Breaking Changes');
    expect(cleanedSemantic).toContain('- Dropped legacy v1 API');

    const echoBody = ['# Changelog', '', '  Changelog  ', '', '# Added', '- New feature'].join('\n');
    const cleanedEcho = sanitizeReleaseSummary(echoBody);
    expect(cleanedEcho).toBe('# Changelog\n\n# Added\n- New feature');
  });

  it('preserves full LocalSend and scrcpy release notes under default 3000/6000 budget', () => {
    const localsendBody = [
      'Contains crucial bug fixes and QoL changes for Android TV.',
      '',
      '- feat: show a banner in the receive tab instead of a popup (@Tienisto)',
      '- fix: keep multicast discovery working on old kernels without `SO_REUSEPORT` (@dev)',
      '- fix: improve large folder transfer speed on Linux (@dev2)',
      '- i18n: update 25 translations (@translators)',
    ].join('\n');
    expect(sanitizeReleaseSummary(localsendBody)).toBe(localsendBody);

    const scrcpyBody = [
      '_To receive a notification when a new release is available, click on **Watch > Custom > Releases** at the top._',
      '',
      '> [!WARNING]',
      '> Only download releases from https://github.com/Genymobile/scrcpy. Never download unofficial binaries.',
      '',
      '**scrcpy v5.2**',
      '',
      '# Highlights',
      '',
      '## Opt-in desktop mode',
      '[scrcpy 5.1](https://x.com/scrcpy_app/status/2132178989493973050) fixed app launching (#7055).',
      'Now v5.2 adds `--vd-desktop-mode` for clean virtual display workflows.',
    ].join('\n');
    const cleanedScrcpy = sanitizeReleaseSummary(scrcpyBody);
    expect(cleanedScrcpy).toContain('## Opt-in desktop mode');
    expect(cleanedScrcpy).toContain('--vd-desktop-mode');
  });
});
