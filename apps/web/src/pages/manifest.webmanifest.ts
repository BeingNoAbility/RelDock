import type { APIRoute } from 'astro';
import { getBasePath, withBase } from '../lib/paths';

export const GET: APIRoute = () => {
  const base = getBasePath();
  const manifest = {
    name: 'RelDock',
    short_name: 'RelDock',
    description: 'Cross-platform open-source app workbench and local update radar.',
    start_url: withBase('zh/'),
    scope: base,
    display: 'standalone',
    background_color: '#F5F6F8',
    theme_color: '#2F5D8A',
    icons: [
      {
        src: withBase('icon.svg'),
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: withBase('icon-192.png'),
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: withBase('icon-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: withBase('icon-maskable-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };

  return new Response(`${JSON.stringify(manifest, null, 2)}\n`, {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
};
