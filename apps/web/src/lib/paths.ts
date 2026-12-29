const DEFAULT_SITE = 'https://reldock.local';
const DEFAULT_REPO = 'beingnoability/reldock';

export function normalizeBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '/').trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const inner = trimmed.replace(/^\/+|\/+$/g, '');
  return inner ? `/${inner}/` : '/';
}

export function getBasePath(): string {
  return normalizeBasePath(import.meta.env.BASE_URL);
}

export function withBase(relPath: string): string {
  const base = getBasePath();
  const clean = relPath.replace(/^\/+/, '');
  if (!clean) {
    return base;
  }
  return `${base}${clean}`;
}

export function getSiteOrigin(astroSite?: URL): string {
  if (astroSite) {
    return astroSite.toString().replace(/\/+$/, '');
  }
  const envSite = typeof process !== 'undefined' ? process.env.RELDOCK_SITE : undefined;
  return (envSite ?? DEFAULT_SITE).trim().replace(/\/+$/, '');
}

export function withSite(relPath: string, astroSite?: URL): string {
  return `${getSiteOrigin(astroSite)}${withBase(relPath)}`;
}

export function getStoragePrefix(): string {
  const envPrefix =
    typeof process !== 'undefined' ? process.env.RELDOCK_STORAGE_PREFIX?.trim() : undefined;
  if (envPrefix) {
    const clean = envPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
    if (clean) {
      return clean;
    }
  }
  const base = getBasePath();
  const slug = base.replace(/^\/+|\/+$/g, '').split('/')[0] ?? '';
  const sanitized = slug.replace(/[^a-zA-Z0-9_-]/g, '');
  return sanitized || 'reldock';
}

export function getProjectRepo(): string {
  if (typeof process !== 'undefined') {
    const candidates = [
      process.env.RELDOCK_PROJECT_REPO,
      process.env.RELDOCK_REPO,
      process.env.GITHUB_REPOSITORY,
    ];
    for (const raw of candidates) {
      const clean = raw?.trim();
      if (clean && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) {
        return clean;
      }
    }
  }
  return DEFAULT_REPO;
}
