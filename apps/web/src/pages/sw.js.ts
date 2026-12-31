import type { APIRoute } from 'astro';
import { getBasePath, getStoragePrefix, normalizeBasePath } from '../lib/paths';

const SW_BODY = [
  'const CACHE_NAME = CACHE_PREFIX + "v1";',
  'const SHELL = [',
  '  BASE + "zh/", BASE + "en/", BASE + "zh/stack/", BASE + "en/stack/",',
  '  BASE + "boot.js", BASE + "manifest.webmanifest", BASE + "icon.svg",',
  '];',
  'const STATIC = new Set([',
  '  BASE + "boot.js", BASE + "manifest.webmanifest", BASE + "icon.svg",',
  '  BASE + "icon-192.png", BASE + "icon-512.png", BASE + "icon-maskable-512.png",',
  '  BASE + "apple-touch-icon.png",',
  ']);',
  '',
  'self.addEventListener("install", (event) => {',
  '  const warm = (c) => c.addAll(SHELL).catch(() => Promise.all(SHELL.map((u) => c.add(u).catch(() => undefined))));',
  '  event.waitUntil(caches.open(CACHE_NAME).then(warm));',
  '  self.skipWaiting();',
  '});',
  '',
  'self.addEventListener("activate", (event) => {',
  '  const sweep = (keys) => Promise.all(',
  '    keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k)),',
  '  );',
  '  event.waitUntil(caches.keys().then(sweep).then(() => self.clients.claim()));',
  '});',
  '',
  'async function networkFirst(req) {',
  '  try {',
  '    const res = await fetch(req);',
  '    if (res.ok) {',
  '      const copy = res.clone();',
  '      caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => undefined);',
  '    }',
  '    return res;',
  '  } catch {',
  '    const cache = await caches.open(CACHE_NAME);',
  '    return (await cache.match(req)) || new Response("Offline", { status: 503 });',
  '  }',
  '}',
  '',
  'async function cacheFirst(req) {',
  '  const cache = await caches.open(CACHE_NAME);',
  '  const hit = await cache.match(req);',
  '  if (hit) return hit;',
  '  const res = await fetch(req);',
  '  if (res.ok) cache.put(req, res.clone()).catch(() => undefined);',
  '  return res;',
  '}',
  '',
  'self.addEventListener("fetch", (event) => {',
  '  const req = event.request;',
  '  if (req.method !== "GET") return;',
  '  const url = new URL(req.url);',
  '  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;',
  '  const p = url.pathname;',
  '  if (req.mode === "navigate" || p.startsWith(BASE + "api/v1/")) {',
  '    event.respondWith(networkFirst(req));',
  '  } else if (p.startsWith(BASE + "_astro/") || p.startsWith(BASE + "icons/") || STATIC.has(p)) {',
  '    event.respondWith(cacheFirst(req));',
  '  }',
  '});',
].join('\n');

function sanitizeStoragePrefix(raw: string): string {
  const clean = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return clean || 'reldock';
}

export function buildServiceWorkerSource(base: string, storagePrefix: string): string {
  const normalizedBase = normalizeBasePath(base);
  const cachePrefix = `${sanitizeStoragePrefix(storagePrefix)}:pwa-`;
  return [
    `const BASE = ${JSON.stringify(normalizedBase)};`,
    `const CACHE_PREFIX = ${JSON.stringify(cachePrefix)};`,
    SW_BODY,
    '',
  ].join('\n');
}

export const GET: APIRoute = () => {
  const source = buildServiceWorkerSource(getBasePath(), getStoragePrefix());
  return new Response(source, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache',
    },
  });
};
