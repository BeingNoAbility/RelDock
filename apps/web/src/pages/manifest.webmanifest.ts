import type { APIRoute } from 'astro';
import { getBasePath, normalizeBasePath } from '../lib/paths';

export interface WebAppManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

export interface WebAppManifestShortcut {
  name: string;
  short_name: string;
  description: string;
  url: string;
  icons: WebAppManifestIcon[];
}

export interface WebAppManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  background_color: string;
  theme_color: string;
  icons: WebAppManifestIcon[];
  shortcuts: WebAppManifestShortcut[];
}

function joinBase(base: string, relPath: string): string {
  const clean = relPath.replace(/^\/+/, '');
  return clean ? `${base}${clean}` : base;
}

function buildManifestIcons(base: string): WebAppManifestIcon[] {
  return [
    { src: joinBase(base, 'icon.svg'), sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    { src: joinBase(base, 'icon-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: joinBase(base, 'icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' },
    {
      src: joinBase(base, 'icon-maskable-512.png'),
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ];
}

function buildManifestShortcuts(base: string): WebAppManifestShortcut[] {
  const iconSrc = joinBase(base, 'icon-192.png');
  return [
    {
      name: '我的软件 · My Apps',
      short_name: '我的软件',
      description: '打开本地已收藏软件与更新雷达 / Open saved apps and update radar',
      url: joinBase(base, 'zh/stack/'),
      icons: [{ src: iconSrc, sizes: '192x192', type: 'image/png' }],
    },
    {
      name: '软件清单 · Catalog',
      short_name: '软件清单',
      description: '浏览跨平台开源软件清单 / Browse open-source app catalog',
      url: joinBase(base, 'zh/'),
      icons: [{ src: iconSrc, sizes: '192x192', type: 'image/png' }],
    },
  ];
}

export function buildManifestObject(rawBase?: string): WebAppManifest {
  const base = normalizeBasePath(rawBase ?? getBasePath());
  return {
    id: base,
    name: 'RelDock',
    short_name: 'RelDock',
    description: 'Cross-platform open-source app workbench and local update radar.',
    start_url: joinBase(base, 'zh/'),
    scope: base,
    display: 'standalone',
    background_color: '#F5F6F8',
    theme_color: '#2F5D8A',
    icons: buildManifestIcons(base),
    shortcuts: buildManifestShortcuts(base),
  };
}

export const GET: APIRoute = () => {
  const manifest = buildManifestObject(getBasePath());
  return new Response(`${JSON.stringify(manifest, null, 2)}\n`, {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
};
