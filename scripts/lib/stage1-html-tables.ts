import type { AppRegistryEntry, CategoryEntry } from '@reldock/schema';
import type { BenchmarkSummary } from '../../packages/matcher/test/fixtures/real-releases.js';
import type { DenylistSelfTestResult } from './denylist-check.js';
import type { FileLineAudit } from './line-audit.js';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function statusPill(status: 'ok' | 'warn' | 'error' | 'missing', label: string): string {
  const colorMap = { ok: '#16A34A', warn: '#D97706', missing: '#9CA3AF', error: '#DC2626' };
  return `<span class="pill"><span class="dot" style="background:${colorMap[status]}"></span>${escapeHtml(label)}</span>`;
}

export function renderCategoryTags(categories: readonly CategoryEntry[]): string {
  if (categories.length === 0) {
    return '<span class="sub">尚未载入分类</span>';
  }
  return categories
    .map(
      (cat) =>
        `<span class="pill">${escapeHtml(cat.zh)} <span class="sub">(${escapeHtml(cat.en)})</span></span>`,
    )
    .join(' ');
}

export function renderAppPreviewRows(apps: readonly AppRegistryEntry[]): string {
  return apps
    .map((app) => {
      const ecoTags = Object.keys(app.ecosystems ?? {}).join(', ') || 'GitHub Releases';
      const overrideCount = Object.keys(app.assetOverrides ?? {}).length;
      return `<tr>
        <td><strong>${escapeHtml(app.name)}</strong><div class="sub mono">${escapeHtml(app.repo)}</div></td>
        <td><span class="sub">${escapeHtml(app.categories.join(', '))}</span></td>
        <td><div>${escapeHtml(app.i18n.zh)}</div><div class="sub">${escapeHtml(app.i18n.en)}</div></td>
        <td class="sub">${escapeHtml(ecoTags)}</td>
        <td class="num">${overrideCount}</td>
      </tr>`;
    })
    .join('\n');
}

export function renderMatcherRows(matcher: BenchmarkSummary): string {
  return matcher.perApp
    .map((app) => {
      const pct = ((app.checksPassed / Math.max(1, app.checksTotal)) * 100).toFixed(1);
      const pill = statusPill(app.failures.length === 0 ? 'ok' : 'error', `${pct}%`);
      return `<tr>
        <td><strong>${escapeHtml(app.appId)}</strong><div class="sub">${escapeHtml(app.repo)}</div></td>
        <td class="num">${app.assetCount}</td>
        <td class="num">${app.recommendedCount}</td>
        <td class="num">${app.droppedCount}</td>
        <td class="num">${app.checksPassed}/${app.checksTotal}</td>
        <td>${pill}</td>
      </tr>`;
    })
    .join('\n');
}

export function renderSelfTestRows(tests: readonly DenylistSelfTestResult[]): string {
  return tests
    .map((t) => {
      const pill = statusPill(t.passed ? 'ok' : 'error', t.passed ? '通过' : '失败');
      const expected = t.expectedBlocked ? '应拦截' : '应放行';
      const actual = t.actualBlocked ? `已拦截 (${t.reasons.join(', ')})` : '已放行';
      return `<tr>
        <td>${escapeHtml(t.name)}</td>
        <td>${expected}</td>
        <td>${escapeHtml(actual)}</td>
        <td>${pill}</td>
      </tr>`;
    })
    .join('\n');
}

export function renderLineAuditRows(files: readonly FileLineAudit[]): string {
  return files
    .map((f) => {
      const label = f.status === 'ok' ? '健康' : f.status === 'warn' ? '超过软限' : '超过硬限';
      return `<tr>
        <td class="mono">${escapeHtml(f.file)}</td>
        <td class="num">${f.effectiveLines}</td>
        <td class="num">${f.softLimit} / ${f.hardLimit}</td>
        <td>${statusPill(f.status, label)}</td>
      </tr>`;
    })
    .join('\n');
}
