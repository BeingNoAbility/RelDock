import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ESLint } from 'eslint';
import { afterEach, describe, expect, it } from 'vitest';
import { auditWebDist } from '../lib/web-audit.js';

const FULL_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'";
const REDIRECT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'";

const tempDirs: string[] = [];

function writeFile(root: string, relPath: string, content: string): void {
  const full = join(root, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

function makeIncompressibleJs(byteCount: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let seed = 0x12345678;
  const out: string[] = [];
  for (let i = 0; i < byteCount; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out.push(chars[(seed >>> 16) % chars.length] ?? 'A');
  }
  return `export const data = "${out.join('')}";\n`;
}

function createValidDist(base = '/', prefix = 'reldock'): string {
  const dir = mkdtempSync(join(tmpdir(), 'reldock-verify-web-'));
  tempDirs.push(dir);
  writeFile(dir, 'boot.js', 'console.log("boot");\n');
  writeFile(dir, 'icon.svg', '<svg></svg>');
  writeFile(dir, 'icon-192.png', 'png');
  writeFile(dir, '_astro/app.css', 'body{margin:0}');
  writeFile(dir, '_astro/index.astro_astro_type_script_index_0_lang.abc.js', 'export const ok=1;\n');
  writeFile(dir, '_astro/peek-mount.def.js', 'export const peek="aria-modal";\n');
  writeFile(dir, 'api/v1/latest-versions.json', '{"apps":{"localsend":"v1.19.1"}}\n');
  writeFile(
    dir,
    'index.html',
    `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${REDIRECT_CSP}"><meta http-equiv="refresh" content="0;url=${base}zh/"><link rel="manifest" href="${base}manifest.webmanifest"><link rel="stylesheet" href="${base}_astro/app.css"></head><body><a href="${base}zh/">ZH</a></body></html>`,
  );
  writeFile(
    dir,
    'zh/index.html',
    `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${FULL_CSP}"><meta name="reldock-base" content="${base}"><meta name="reldock-storage-prefix" content="${prefix}"><link rel="stylesheet" href="${base}_astro/app.css"><script src="${base}boot.js"></script><script type="module" src="${base}_astro/index.astro_astro_type_script_index_0_lang.abc.js"></script></head><body><div data-payload="{&#34;note&#34;:&#34;style=ok&#34;}"></div><img src="data:image/svg+xml,%3Csvg/%3E" alt=""><a href="${base}zh/stack/">Stack</a><a href="https://github.com/localsend/localsend">GH</a><a href="unigetui://package?manager=Winget&amp;id=a">UG</a><a href="githubstore://repo/a/b">KS</a><a href="obtainium://app/abc">OB</a><a href="appstream://org.app">AS</a><a href="mailto:test@example.com">M</a><a href="#top">Top</a></body></html>`,
  );
  writeFile(
    dir,
    'zh/stack/index.html',
    `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${FULL_CSP}"><meta name="reldock-base" content="${base}"><script src="${base}boot.js"></script></head><body><a href="${base}zh/">Home</a></body></html>`,
  );
  writeFile(
    dir,
    'manifest.webmanifest',
    JSON.stringify({
      name: 'RelDock',
      scope: base,
      start_url: `${base}zh/`,
      icons: [{ src: `${base}icon-192.png`, sizes: '192x192', type: 'image/png' }],
      shortcuts: [
        { name: 'My Apps', url: `${base}zh/stack/` },
        { name: 'Catalog', url: `${base}zh/` },
      ],
    }),
  );
  writeFile(
    dir,
    'sw.js',
    `const BASE = ${JSON.stringify(base)};\nconst CACHE_PREFIX = ${JSON.stringify(`${prefix}:pwa-`)};\nself.addEventListener('fetch', () => {});\n`,
  );
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('auditWebDist static verifier', () => {
  it('passes valid root and subpath builds and auto-detects storage prefix', () => {
    const rootReport = auditWebDist({ distDir: createValidDist('/', 'reldock'), expectedBase: '/' });
    expect(rootReport.passed).toBe(true);
    expect(rootReport.htmlCount).toBe(3);

    const subReport = auditWebDist({
      distDir: createValidDist('/RelDock/', 'RelDock'),
      expectedBase: '/RelDock',
    });
    expect(subReport.passed).toBe(true);
    expect(subReport.expectedBase).toBe('/RelDock/');
    expect(subReport.storagePrefix).toBe('RelDock');
  });

  it('flags inline script, inline style tag, inline style attr, and nested anchors', () => {
    const dir = createValidDist();
    writeFile(
      dir,
      'zh/index.html',
      `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${FULL_CSP}"><meta name="reldock-base" content="/"><style>body{color:red}</style><script>alert(1)</script><script src="/boot.js">x()</script></head><body><div style="margin:0"><a href="/zh/"><span><a href="/zh/stack/">Nested</a></span></a></div></body></html>`,
    );
    const rules = new Set(auditWebDist({ distDir: dir, expectedBase: '/' }).violations.map((v) => v.rule));
    expect([...rules]).toEqual(
      expect.arrayContaining(['inline-script', 'inline-style-tag', 'inline-style-attr', 'nested-anchor']),
    );
  });

  it('flags missing worker-src, unsafe CSP, bad base meta, data: links, and broken subpath links', () => {
    const dir = createValidDist('/RelDock/', 'RelDock');
    writeFile(
      dir,
      'zh/index.html',
      `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="script-src 'self' 'unsafe-inline'; style-src 'self'; connect-src 'self'"><meta name="reldock-base" content="/"></head><body><a href="/zh/stack/">WrongBase</a><a href="/RelDock/missing.html">Broken</a><a href="javascript:void(0)">JS</a><a href="data:text/html,hi">Data</a></body></html>`,
    );
    const report = auditWebDist({ distDir: dir, expectedBase: '/RelDock/', storagePrefix: 'RelDock' });
    const rules = new Set(report.violations.map((v) => v.rule));
    expect([...rules]).toEqual(
      expect.arrayContaining([
        'csp-unsafe', 'csp-directive', 'base-meta', 'wrong-base-path', 'broken-local-link', 'unsafe-url',
      ]),
    );
    expect(report.violations.filter((v) => v.rule === 'unsafe-url').length).toBe(2);
  });

  it('flags invalid manifest scope/shortcuts and missing or malformed sw.js', () => {
    const dir = createValidDist('/RelDock/', 'reldock');
    writeFile(
      dir,
      'manifest.webmanifest',
      JSON.stringify({ scope: '/', start_url: '/zh/', shortcuts: [{ name: 'One', url: '/zh/' }] }),
    );
    unlinkSync(join(dir, 'sw.js'));
    const r1 = auditWebDist({ distDir: dir, expectedBase: '/RelDock/', storagePrefix: 'reldock' });
    expect(r1.violations.some((v) => v.rule === 'manifest-invalid')).toBe(true);
    expect(r1.violations.some((v) => v.rule === 'sw-invalid')).toBe(true);

    writeFile(dir, 'sw.js', `const BASE = "/";\nconst CACHE_PREFIX = "other:pwa-";\n${'//\n'.repeat(100)}`);
    const swMsgs = auditWebDist({ distDir: dir, expectedBase: '/RelDock/', storagePrefix: 'reldock' })
      .violations.filter((v) => v.rule === 'sw-invalid')
      .map((v) => v.message);
    expect(swMsgs.some((m) => m.includes('100'))).toBe(true);
    expect(swMsgs.some((m) => m.includes('BASE'))).toBe(true);
    expect(swMsgs.some((m) => m.includes('reldock:pwa-'))).toBe(true);
  });

  it('enforces gzip size budgets for home, peek, max chunk, and latest-versions.json', () => {
    const dir = createValidDist();
    writeFile(dir, '_astro/index.astro_astro_type_script_index_0_lang.abc.js', makeIncompressibleJs(14_000));
    writeFile(dir, '_astro/peek-mount.def.js', makeIncompressibleJs(18_000));
    writeFile(dir, '_astro/giant-chunk.xyz.js', makeIncompressibleJs(52_000));
    writeFile(dir, 'api/v1/latest-versions.json', JSON.stringify({ data: makeIncompressibleJs(14_000) }));
    const files = new Set(
      auditWebDist({ distDir: dir, expectedBase: '/' })
        .violations.filter((v) => v.rule === 'bundle-budget')
        .map((v) => v.file),
    );
    expect([...files]).toEqual(
      expect.arrayContaining([
        '_astro/index.astro_astro_type_script_index_0_lang.abc.js',
        '_astro/peek-mount.def.js',
        '_astro/giant-chunk.xyz.js',
        'api/v1/latest-versions.json',
      ]),
    );
  });

  it('passes clean frozen detail pages and fails frozen pages leaking download or launcher links', () => {
    const cleanDir = createValidDist();
    writeFile(
      cleanDir,
      'en/app/frozen-app/index.html',
      `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${FULL_CSP}"><meta name="reldock-base" content="/"><script src="/boot.js"></script></head><body><article id="rd-app-detail" data-app-frozen="1"><a href="/zh/">Back</a><a href="https://github.com/owner/frozen-app">Repo</a></article></body></html>`,
    );
    const cleanReport = auditWebDist({ distDir: cleanDir, expectedBase: '/' });
    expect(cleanReport.passed).toBe(true);

    const leakyDir = createValidDist();
    writeFile(
      leakyDir,
      'en/app/leaky-app/index.html',
      `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${FULL_CSP}"><meta name="reldock-base" content="/"><script src="/boot.js"></script></head><body><article id="rd-app-detail" data-app-frozen="1"><a href="https://github.com/owner/leaky-app/releases/download/v1.0/app.exe">DL</a><a href="unigetui://package?manager=Winget&amp;id=Owner.App">UG</a><a href="githubstore://repo/owner/leaky-app">KS</a><a href="obtainium://app/abc">OB</a><a href="appstream://org.owner.App">AS</a></article></body></html>`,
    );
    const leakyReport = auditWebDist({ distDir: leakyDir, expectedBase: '/' });
    expect(leakyReport.passed).toBe(false);
    const leaks = leakyReport.violations.filter((v) => v.rule === 'frozen-download-leak');
    expect(leaks).toHaveLength(5);
    expect(leaks.every((v) => v.file === 'en/app/leaky-app/index.html')).toBe(true);
  });
});

describe('ESLint compile-time security gates', () => {
  it('blocks unsafe DOM/HTML sinks in src and allows safe DOM writes and tests', async () => {
    const eslint = new ESLint();
    const badTsx = [
      'export function Bad({ el, html }: { el: HTMLElement; html: string }) {',
      '  el.innerHTML = html; el.outerHTML = html; document.write(html);',
      '  el.insertAdjacentHTML("beforeend", html); el["insertAdjacentHTML"]("afterbegin", html);',
      '  eval(html); const fn = new Function(html); fn();',
      '  return <div dangerouslySetInnerHTML={{ __html: html }} />;',
      '}',
    ].join('\n');
    const [tsxRes] = await eslint.lintText(badTsx, { filePath: 'apps/web/src/islands/Bad.tsx' });
    const secErrors = (tsxRes?.messages ?? []).filter(
      (m) => m.ruleId === 'reldock-security/no-unsafe-dom-html' && m.severity === 2,
    );
    expect(secErrors.length).toBe(8);

    const [astroRes] = await eslint.lintText('---\nconst x = "hi";\n---\n<div set:html={x} />\n', {
      filePath: 'apps/web/src/components/Bad.astro',
    });
    expect(
      (astroRes?.messages ?? []).some(
        (m) => m.ruleId === 'astro/no-set-html-directive' && m.severity === 2,
      ),
    ).toBe(true);

    const [safeRes] = await eslint.lintText(
      'export function safe(el: HTMLElement, text: string): void { el.textContent = text; }\n',
      { filePath: 'apps/web/src/lib/safe.ts' },
    );
    expect((safeRes?.messages ?? []).filter((m) => m.severity === 2)).toEqual([]);

    const [testRes] = await eslint.lintText(
      'export function helper(el: HTMLElement): void { el.innerHTML = "ok"; }\n',
      { filePath: 'apps/web/test/sample.test.ts' },
    );
    expect((testRes?.messages ?? []).some((m) => m.ruleId === 'reldock-security/no-unsafe-dom-html')).toBe(
      false,
    );
  });
});
