import {
  SAFE_REPO_SLUG,
  assertSafeId,
  escapeXml,
  normalizeBaseUrl,
  sanitizePlainLine,
} from './sanitize.js';
import type { ExportableApp, TextExportResult } from './types.js';

export interface OpmlExportOptions {
  siteBaseUrl: string;
  title?: string;
  dateCreated?: string;
}

export function exportOpml(
  apps: readonly ExportableApp[],
  options: OpmlExportOptions,
): TextExportResult {
  const baseUrl = normalizeBaseUrl(options.siteBaseUrl);
  const title = escapeXml(sanitizePlainLine(options.title ?? 'RelDock Open-Source Releases', 80));
  const dateCreated = escapeXml(options.dateCreated ?? new Date().toUTCString());
  const outlines: string[] = [];
  const includedIds: string[] = [];
  const seen = new Set<string>();

  for (const app of apps) {
    if (seen.has(app.id)) {
      continue;
    }
    seen.add(app.id);
    const safeRepo = assertSafeId(app.repo, SAFE_REPO_SLUG, 'repo');
    const safeName = escapeXml(sanitizePlainLine(app.name, 100));
    const xmlUrl = escapeXml(`${baseUrl}/api/v1/feeds/${encodeURIComponent(app.id)}.xml`);
    const htmlUrl = escapeXml(`https://github.com/${safeRepo}/releases`);
    outlines.push(
      `      <outline type="rss" text="${safeName}" title="${safeName}" xmlUrl="${xmlUrl}" htmlUrl="${htmlUrl}" />`,
    );
    includedIds.push(app.id);
  }

  const content = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${title}</title>`,
    `    <dateCreated>${dateCreated}</dateCreated>`,
    '  </head>',
    '  <body>',
    `    <outline text="${title}" title="${title}">`,
    ...outlines,
    '    </outline>',
    '  </body>',
    '</opml>',
    '',
  ].join('\n');

  return { content, includedIds, skippedIds: [] };
}
