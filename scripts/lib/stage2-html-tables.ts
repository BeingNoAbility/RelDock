import type { FileLineAudit } from './line-audit.js';
import type { ArtifactCheckItem, AuditedAppRow, CrossRegistryRow } from './stage2-audit.js';
import type { Stage2SelfTestResult } from './stage2-self-tests.js';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function statusPill(status: 'ok' | 'warn' | 'muted' | 'error' | 'accent', label: string): string {
  const colorMap = {
    ok: '#16A34A',
    warn: '#D97706',
    muted: '#9CA3AF',
    error: '#DC2626',
    accent: '#2F5D8A',
  };
  return `<span class="pill"><span class="dot" style="background:${colorMap[status]}"></span>${escapeHtml(label)}</span>`;
}

export function renderArtifactCheckRows(items: readonly ArtifactCheckItem[]): string {
  return items
    .map(
      (item) => `<tr>
      <td class="mono"><strong>${escapeHtml(item.name)}</strong></td>
      <td>${escapeHtml(item.detail)}</td>
      <td>${statusPill(item.passed ? 'ok' : 'error', item.passed ? '通过' : '失败')}</td>
    </tr>`,
    )
    .join('\n');
}

export function renderSelfTestRows(tests: readonly Stage2SelfTestResult[]): string {
  return tests
    .map((t) => {
      const catLabel = t.category === 'sentinel' ? '异常冻结哨兵' : '跨源哈希防误报';
      return `<tr>
        <td>${statusPill(t.category === 'sentinel' ? 'accent' : 'muted', catLabel)}</td>
        <td>${escapeHtml(t.name)}</td>
        <td class="mono">${escapeHtml(t.expected)}</td>
        <td class="mono">${escapeHtml(t.actual)}</td>
        <td>${statusPill(t.passed ? 'ok' : 'error', t.passed ? '通过' : '失败')}</td>
      </tr>`;
    })
    .join('\n');
}

function crossStatusPill(status: CrossRegistryRow['check']['status']): string {
  if (status === 'verified') return statusPill('ok', '已核对 (Tier A)');
  if (status === 'pending') return statusPill('warn', '上游滞后 (中性)');
  if (status === 'mismatch') return statusPill('error', '哈希冲突 (冻结)');
  return statusPill('muted', '暂未覆盖 (中性)');
}

export function renderCrossRegistryRows(rows: readonly CrossRegistryRow[]): string {
  const order = { mismatch: 0, verified: 1, pending: 2, unavailable: 3 };
  const sorted = [...rows].sort((a, b) => order[a.check.status] - order[b.check.status]);
  return sorted
    .map((row) => {
      const sha = row.check.upstreamSha256 ? `${row.check.upstreamSha256.slice(0, 12)}…` : '—';
      return `<tr>
        <td><strong>${escapeHtml(row.appName)}</strong><div class="sub mono">${escapeHtml(row.appId)}</div></td>
        <td class="mono">${escapeHtml(row.githubTag)}</td>
        <td class="mono">${escapeHtml(row.check.source)}</td>
        <td class="mono">${escapeHtml(row.check.upstreamVersion ?? '—')}</td>
        <td class="mono">${escapeHtml(sha)}</td>
        <td>${crossStatusPill(row.check.status)}</td>
      </tr>`;
    })
    .join('\n');
}

function trustTierPill(entity: AuditedAppRow['entity']): string {
  if (entity.trust.frozen) return statusPill('error', '已冻结');
  if (entity.trust.tier === 'A') return statusPill('ok', 'Tier A · 跨源互证');
  if (entity.trust.tier === 'B') return statusPill('accent', 'Tier B · 构建溯源');
  return statusPill('muted', 'Tier C · 上游直发');
}

function formatDateShort(iso: string): string {
  return iso.slice(0, 10);
}

export function renderSyncedAppRows(rows: readonly AuditedAppRow[]): string {
  return rows
    .map((row) => {
      const { entity } = row;
      const iconImg = row.iconDataUri
        ? `<img class="app-icon" src="${row.iconDataUri}" alt="${escapeHtml(entity.name)}" width="36" height="36" />`
        : '<div class="app-icon"></div>';
      const platforms = entity.platforms.join(', ') || '—';
      const lockBadge = row.locked
        ? statusPill('ok', `已钉扎 #${entity.repoDatabaseId}`)
        : statusPill('error', '未锁定');
      return `<tr>
        <td>
          <div class="app-cell">
            ${iconImg}
            <div>
              <strong>${escapeHtml(entity.name)}</strong>
              <div class="sub mono">${escapeHtml(entity.repo)}</div>
            </div>
          </div>
        </td>
        <td class="mono">${escapeHtml(entity.release.tag)}<div class="sub">${escapeHtml(formatDateShort(entity.release.publishedAt))}</div></td>
        <td class="mono">${escapeHtml(entity.license.spdxId)}</td>
        <td class="mono">${escapeHtml(platforms)}<div class="sub">${entity.assets.length} 匹配资产</div></td>
        <td>${trustTierPill(entity)}</td>
        <td>${lockBadge}</td>
        <td class="mono">${escapeHtml(row.iconMeta)}<div class="sub">${(row.iconBytes / 1024).toFixed(1)} KB</div></td>
      </tr>`;
    })
    .join('\n');
}

export function renderLineAuditRows(files: readonly FileLineAudit[]): string {
  return files
    .map((f) => {
      const label = f.status === 'ok' ? '健康' : f.status === 'warn' ? '超过软限' : '超过硬限';
      const tone = f.status === 'ok' ? 'ok' : f.status === 'warn' ? 'warn' : 'error';
      return `<tr>
        <td class="mono">${escapeHtml(f.file)}</td>
        <td class="num">${f.effectiveLines}</td>
        <td class="num">${f.softLimit} / ${f.hardLimit}</td>
        <td>${statusPill(tone, label)}</td>
      </tr>`;
    })
    .join('\n');
}
