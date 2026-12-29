import type { AppRegistryEntry, CategoryEntry } from '@reldock/schema';
import type { BenchmarkSummary } from '../../packages/matcher/test/fixtures/real-releases.js';
import type { DenylistSelfTestResult, DenylistViolation } from './denylist-check.js';
import type { FileLineAudit } from './line-audit.js';
import {
  escapeHtml,
  renderAppPreviewRows,
  renderCategoryTags,
  renderLineAuditRows,
  renderMatcherRows,
  renderSelfTestRows,
  statusPill,
} from './stage1-html-tables.js';

export interface RegistryAuditSummary {
  categoriesStatus: 'ok' | 'missing' | 'error';
  categoriesCount: number;
  categories: CategoryEntry[];
  denylistStatus: 'ok' | 'missing' | 'error';
  denylistStats: { keywords: number; topics: number; repos: number };
  appsStatus: 'ok' | 'missing' | 'error';
  appsCount: number;
  apps: AppRegistryEntry[];
  errors: string[];
  denylistViolations: DenylistViolation[];
  denylistSelfTests: DenylistSelfTestResult[];
}

export interface Stage1ReportData {
  generatedAt: string;
  overallPassed: boolean;
  registry: RegistryAuditSummary;
  matcher: BenchmarkSummary;
  lineAudit: FileLineAudit[];
}

const REPORT_CSS = `
  :root { --bg:#F5F6F8; --card:#FFFFFF; --border:#E5E7EB; --ink:#18181B; --muted:#52525B; --accent:#2F5D8A; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); line-height:1.6; }
  .wrap { max-width:1120px; margin:0 auto; padding:32px 20px 64px; }
  header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:24px; }
  h1 { margin:0; font-size:24px; font-weight:700; letter-spacing:-0.01em; }
  h2 { margin:0 0 14px; font-size:16px; font-weight:600; }
  .sub { font-size:13px; color:var(--muted); }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:16px; margin-bottom:24px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:16px; padding:20px; margin-bottom:20px; }
  .kpi { font-size:28px; font-weight:700; font-variant-numeric:tabular-nums; color:var(--accent); margin:6px 0 4px; }
  .pills { display:flex; flex-wrap:wrap; gap:8px; margin-top:8px; }
  .pill { display:inline-flex; align-items:center; gap:7px; font-size:13px; color:var(--ink); background:#F9FAFB; border:1px solid var(--border); border-radius:999px; padding:3px 10px; white-space:nowrap; }
  .dot { width:8px; height:8px; border-radius:999px; display:inline-block; flex-shrink:0; }
  .table-wrap { width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch; }
  table { width:100%; border-collapse:collapse; font-size:14px; }
  th, td { text-align:left; padding:10px 12px; border-bottom:1px solid var(--border); vertical-align:top; }
  th { font-size:12px; text-transform:uppercase; letter-spacing:0.03em; color:var(--muted); background:#FAFAFA; white-space:nowrap; }
  .num, .mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-variant-numeric:tabular-nums; }
  .num { text-align:right; white-space:nowrap; }
  .alert { background:#FEF2F2; border:1px solid #FECACA; color:#991B1B; border-radius:12px; padding:14px 16px; margin-bottom:16px; font-size:14px; }
  footer { margin-top:24px; font-size:12px; color:var(--muted); text-align:center; }
`;

function renderKpiCards(data: Stage1ReportData): string {
  const accuracyPct = (data.matcher.accuracy * 100).toFixed(2);
  const maxLines = Math.max(0, ...data.lineAudit.map((f) => f.effectiveLines));
  const warnLines = data.lineAudit.filter((f) => f.status === 'warn').length;
  const errLines = data.lineAudit.filter((f) => f.status === 'error').length;
  const selfPassed = data.registry.denylistSelfTests.filter((t) => t.passed).length;
  const hasRegError =
    data.registry.errors.length > 0 || data.registry.denylistViolations.length > 0;
  const regState = hasRegError ? 'error' : data.registry.appsStatus === 'ok' ? 'ok' : 'missing';
  const regLabel =
    data.registry.appsStatus === 'ok'
      ? `${data.registry.appsCount} 款软件 · ${data.registry.categoriesCount} 分类 · ${data.registry.denylistViolations.length} 违规`
      : data.registry.appsStatus === 'missing'
        ? '等待 apps.yaml（已容错自测）'
        : `${data.registry.errors.length} 项校验错误`;
  const gateState = errLines > 0 ? 'error' : warnLines > 0 ? 'warn' : 'ok';
  const gateLabel = `${errLines} err / ${warnLines} warn · 峰值 ${maxLines} 行`;

  return `<section class="grid">
    <div class="card">
      <div class="sub">Matcher 真实命名准确率</div>
      <div class="kpi">${accuracyPct}%</div>
      <div class="sub">${data.matcher.passedChecks}/${data.matcher.totalChecks} 项校验 · ${data.matcher.totalAssets} 真实资产</div>
    </div>
    <div class="card">
      <div class="sub">精选清单 Schema 与合规</div>
      <div class="kpi">${data.registry.appsCount} 款</div>
      <div>${statusPill(regState, regLabel)}</div>
    </div>
    <div class="card">
      <div class="sub">负面清单拦截自测</div>
      <div class="kpi">${selfPassed}/${data.registry.denylistSelfTests.length}</div>
      <div class="sub">${data.registry.denylistStats.keywords} 词 · ${data.registry.denylistStats.topics} 主题 · ${data.registry.denylistStats.repos} 仓</div>
    </div>
    <div class="card">
      <div class="sub">防巨石代码行数门禁</div>
      <div class="kpi">${data.lineAudit.length} 文件</div>
      <div>${statusPill(gateState, gateLabel)}</div>
    </div>
  </section>`;
}

function renderAppsSection(registry: RegistryAuditSummary): string {
  if (registry.apps.length === 0) {
    return '';
  }
  const withOverrides = registry.apps.filter(
    (app) => Object.keys(app.assetOverrides ?? {}).length > 0,
  ).length;
  return `<section class="card">
    <h2>2. 精选跨端软件双语清单预览（${registry.apps.length} 款 · ${registry.categoriesCount} 分类 · 含正则覆盖 ${withOverrides} 款）</h2>
    <div class="pills" style="margin-bottom:14px">${renderCategoryTags(registry.categories)}</div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>软件 / 仓库</th><th>分类</th><th>双语大白话简介</th><th>上游生态</th><th class="num">覆盖正则</th></tr></thead>
        <tbody>${renderAppPreviewRows(registry.apps)}</tbody>
      </table>
    </div>
  </section>`;
}

export function renderStage1HtmlReport(data: Stage1ReportData): string {
  const errorBlock =
    data.registry.errors.length > 0
      ? `<div class="alert"><strong>Schema / 校验错误：</strong><ul>${data.registry.errors
          .map((e) => `<li>${escapeHtml(e)}</li>`)
          .join('')}</ul></div>`
      : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>RelDock — Stage 1 工程与引擎核查报告</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>RelDock · Stage 1 骨架与引擎核查报告</h1>
      <div class="sub">生成时间：${escapeHtml(data.generatedAt)} · 纯静态零外部依赖检查页</div>
    </div>
    ${statusPill(data.overallPassed ? 'ok' : 'error', data.overallPassed ? '全部门禁通过' : '存在阻塞项')}
  </header>
  ${renderKpiCards(data)}
  ${errorBlock}
  <section class="card">
    <h2>1. 负面清单自动拦截自测（Denylist Guardrail）</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>测试场景</th><th>预期结果</th><th>实际结果</th><th>状态</th></tr></thead>
        <tbody>${renderSelfTestRows(data.registry.denylistSelfTests)}</tbody>
      </table>
    </div>
  </section>
  ${renderAppsSection(data.registry)}
  <section class="card">
    <h2>3. 真实开源软件 Release 资产匹配器基准（16 款软件 / ${data.matcher.totalAssets} 资产）</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>软件</th><th class="num">资产数</th><th class="num">推荐项</th><th class="num">过滤噪声</th><th class="num">通过项</th><th>状态</th></tr></thead>
        <tbody>${renderMatcherRows(data.matcher)}</tbody>
      </table>
    </div>
  </section>
  <section class="card">
    <h2>4. 源文件有效代码行数核查（DESIGN.md §9.1）</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>文件路径</th><th class="num">有效行数</th><th class="num">软限 / 硬限</th><th>状态</th></tr></thead>
        <tbody>${renderLineAuditRows(data.lineAudit)}</tbody>
      </table>
    </div>
  </section>
  <footer>RelDock Stage 1 Verification · Strict USD 0/mo · Zero External Assets</footer>
</div>
</body>
</html>`;
}
