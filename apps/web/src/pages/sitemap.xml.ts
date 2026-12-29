import type { APIRoute } from 'astro';
import { LOCALES } from '../i18n';
import { withSite } from '../lib/paths';
import { getAllApps, getSnapshotData } from '../lib/snapshot';

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const GET: APIRoute = ({ site }) => {
  const snap = getSnapshotData();
  const apps = getAllApps();
  const lastmod = snap.generatedAt.slice(0, 10);

  const entries: Array<{ loc: string; lastmod: string }> = [];
  for (const lang of LOCALES) {
    entries.push({ loc: withSite(`${lang}/`, site), lastmod });
    entries.push({ loc: withSite(`${lang}/stack/`, site), lastmod });
    for (const app of apps) {
      entries.push({
        loc: withSite(`${lang}/app/${app.id}/`, site),
        lastmod: app.release.publishedAt.slice(0, 10),
      });
    }
  }

  const urlsXml = entries
    .map(
      (item) =>
        `  <url>\n    <loc>${xmlEscape(item.loc)}</loc>\n    <lastmod>${xmlEscape(item.lastmod)}</lastmod>\n  </url>`,
    )
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urlsXml,
    '</urlset>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
