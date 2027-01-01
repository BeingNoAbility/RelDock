import type { AppEntity } from '@reldock/schema';

export const DEFAULT_RELDOCK_SITE = 'https://reldock.local';
export const DEFAULT_RELDOCK_BASE = '/';

function pickSiteOrigin(site?: string): string {
  const raw = site ?? process.env.RELDOCK_SITE ?? process.env.RELDOCK_SITE_URL ?? DEFAULT_RELDOCK_SITE;
  return raw.trim().replace(/\/+$/, '') || DEFAULT_RELDOCK_SITE;
}

function normalizeBaseSegment(base?: string): string {
  const raw = base ?? process.env.RELDOCK_BASE ?? DEFAULT_RELDOCK_BASE;
  return raw.trim().replace(/^\/+|\/+$/g, '');
}

export function resolveSiteBaseUrl(options?: {
  siteBaseUrl?: string;
  site?: string;
  base?: string;
}): string {
  const explicit = options?.siteBaseUrl?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const site = pickSiteOrigin(options?.site);
  const segment = normalizeBaseSegment(options?.base);
  return segment ? `${site}/${segment}` : site;
}

export function escapeXml(value: string): string {
  let cleaned = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || code >= 0x20) {
      cleaned += value[i];
    }
  }
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function badgeDotColor(entity: AppEntity): string {
  if (entity.trust.frozen) return '#DC2626';
  if (entity.trust.tier === 'A') return '#16A34A';
  if (entity.trust.tier === 'B') return '#2F5D8A';
  return '#6B7280';
}

function badgeRightLabel(entity: AppEntity): string {
  if (entity.trust.frozen) return 'Frozen';
  return `${entity.release.tag} · Tier ${entity.trust.tier}`;
}

export function renderBadgeSvg(entity: AppEntity): string {
  const leftText = 'RelDock';
  const rightText = badgeRightLabel(entity);
  const leftWidth = 64;
  const rightWidth = Math.max(84, Math.ceil(rightText.length * 6.8) + 26);
  const totalWidth = leftWidth + rightWidth;
  const dotColor = badgeDotColor(entity);
  const ariaLabel = escapeXml(`${entity.name}: ${rightText}`);
  const rightCenter = leftWidth + 14 + (rightWidth - 14) / 2;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="24" viewBox="0 0 ${totalWidth} 24" role="img" aria-label="${ariaLabel}">`,
    `<title>${ariaLabel}</title>`,
    `<rect x="0.5" y="0.5" width="${totalWidth - 1}" height="23" rx="6" fill="#FFFFFF" stroke="#E5E7EB"/>`,
    `<path d="M6 0.5 H${leftWidth} V23.5 H6 A5.5 5.5 0 0 1 0.5 18 V6 A5.5 5.5 0 0 1 6 0.5 Z" fill="#F5F6F8"/>`,
    `<line x1="${leftWidth}" y1="0.5" x2="${leftWidth}" y2="23.5" stroke="#E5E7EB"/>`,
    `<circle cx="${leftWidth + 12}" cy="12" r="3.5" fill="${dotColor}"/>`,
    `<g font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="11" font-weight="600" text-anchor="middle">`,
    `<text x="${leftWidth / 2}" y="15.5" fill="#52525B">${escapeXml(leftText)}</text>`,
    `<text x="${rightCenter.toFixed(1)}" y="15.5" fill="#18181B">${escapeXml(rightText)}</text>`,
    '</g>',
    '</svg>',
  ].join('');
}

function normalizeBaseUrl(siteBaseUrl: string): string {
  return siteBaseUrl.replace(/\/+$/, '');
}

function renderAtomEntry(entity: AppEntity, baseUrl: string): string {
  const detailUrl = `${baseUrl}/en/app/${entity.id}/`;
  const isFrozen = entity.trust.frozen;
  const entryId = isFrozen
    ? `${detailUrl}#frozen`
    : `${detailUrl}#${encodeURIComponent(entity.release.tag)}`;
  const title = isFrozen
    ? `${entity.name} [FROZEN]`
    : `${entity.name} ${entity.release.tag} [Tier ${entity.trust.tier}]`;
  const linkHref = isFrozen ? detailUrl : entity.release.htmlUrl;
  const summaryParts = [
    entity.i18n.en,
    `Repository: ${entity.repo}`,
    `License: ${entity.license.spdxId}`,
    `Trust: Tier ${entity.trust.tier} (${entity.trust.label})`,
  ];
  if (isFrozen) {
    summaryParts.push('Downloads paused pending security review.');
  } else if (entity.release.summary) {
    summaryParts.push(entity.release.summary);
  }
  return [
    '  <entry>',
    `    <id>${escapeXml(entryId)}</id>`,
    `    <title>${escapeXml(title)}</title>`,
    `    <updated>${escapeXml(entity.release.publishedAt)}</updated>`,
    `    <link rel="alternate" type="text/html" href="${escapeXml(linkHref)}"/>`,
    `    <author><name>${escapeXml(entity.repo.split('/')[0] ?? entity.name)}</name></author>`,
    `    <summary type="text">${escapeXml(summaryParts.join(' — '))}</summary>`,
    '  </entry>',
  ].join('\n');
}

export function renderAppAtomFeed(entity: AppEntity, siteBaseUrl?: string): string {
  const baseUrl = normalizeBaseUrl(resolveSiteBaseUrl({ siteBaseUrl }));
  const selfUrl = `${baseUrl}/api/v1/feeds/${entity.id}.xml`;
  const altUrl = `${baseUrl}/en/app/${entity.id}/`;
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${escapeXml(selfUrl)}</id>`,
    `  <title>${escapeXml(`RelDock — ${entity.name} Releases`)}</title>`,
    `  <subtitle>${escapeXml(entity.i18n.en)}</subtitle>`,
    `  <updated>${escapeXml(entity.release.publishedAt)}</updated>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(selfUrl)}"/>`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(altUrl)}"/>`,
    '  <generator>RelDock Pipeline</generator>',
    renderAtomEntry(entity, baseUrl),
    '</feed>',
    '',
  ].join('\n');
}

export function renderAllAtomFeed(
  entities: readonly AppEntity[],
  siteBaseUrl: string | undefined,
  generatedAt: string,
): string {
  const baseUrl = normalizeBaseUrl(resolveSiteBaseUrl({ siteBaseUrl }));
  const selfUrl = `${baseUrl}/api/v1/feeds/all.xml`;
  const sorted = [...entities].sort(
    (a, b) => Date.parse(b.release.publishedAt) - Date.parse(a.release.publishedAt),
  );
  const latestUpdated = sorted[0]?.release.publishedAt ?? generatedAt;
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${escapeXml(selfUrl)}</id>`,
    '  <title>RelDock — All Tracked Releases</title>',
    '  <subtitle>Verified cross-platform open-source releases tracked by RelDock.</subtitle>',
    `  <updated>${escapeXml(latestUpdated)}</updated>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(selfUrl)}"/>`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(`${baseUrl}/en/`)}"/>`,
    '  <generator>RelDock Pipeline</generator>',
    ...sorted.map((entity) => renderAtomEntry(entity, baseUrl)),
    '</feed>',
    '',
  ].join('\n');
}
